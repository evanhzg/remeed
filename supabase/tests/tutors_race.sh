#!/bin/sh
# Two people at the very same moment (supabase/tests/tutors.sql runs alone and can't show it): two last
# tutors leaving, or deleting their accounts, together; one code used by two phones; one set of digits
# confirmed twice. On a throwaway database only: it writes, and cleans up what it made.
#   PGHOST=127.0.0.1 PGPORT=… PGUSER=postgres PGPASSWORD=… sh supabase/tests/tutors_race.sh
set -eu
case "${PGHOST:-}" in 127.0.0.1 | localhost) ;; *) echo 'a local throwaway database only'; exit 1 ;; esac
q() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }
many() { echo "$1" | q; }
fail() { echo "FAIL $1"; exit 1; }
A=$(q -c 'select gen_random_uuid()'); B=$(q -c 'select gen_random_uuid()'); K=$(q -c 'select gen_random_uuid()')
had=$(q -c "select count(*) from public.app_config where key = 'tutors'")
[ "$had" = 0 ] || fail 'this database already has the tutors opened by hand'
T=$(mktemp -d) # small text answers, left for a look after a failure
clean() {
  q -c "update public.minors set delete_confirmed_at = now() where user_id = '$K'; delete from auth.users where id = '$K'; delete from auth.users where id in ('$A', '$B'); delete from public.app_config where key = 'tutors'" || true
}
trap clean EXIT
q -c "insert into public.app_config (key, value) values ('tutors', '{\"open\": true}');
  insert into auth.users (id, email) select u, u || '@test.invalid' from unnest(array['$A', '$B', '$K']::uuid[]) u;
  insert into public.profiles (user_id, name) values ('$A', 'A'), ('$B', 'B')"
code=$(q -c "select public.meedling_create('$A', '$K', 'K', public.today_fr() - 3000, '{}', 1, 1) ->> 'code'")
as() { echo "select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"role\":\"authenticated\"}', true);"; }

# The same code on two phones: each waits after using it, before it is committed.
for i in 1 2; do many "begin; select 'got:' || (public.meedling_open('$code') ->> 'name'); select pg_sleep(1); commit" > "$T/open$i" 2>&1 & done
wait
[ "$(cat "$T"/open* | grep -c 'got:K')" = 1 ] || fail 'one code, two phones'

both() { many "begin; select public.tutor_add('$K', '$B', '$A') where not exists (select 1 from public.guardianships where minor_id = '$K' and tutor_id = '$B'); commit"; }
left() { q -c "select count(*) from public.guardianships where minor_id = '$K'"; }

both
for u in $A $B; do many "begin; $(as "$u") select 'answer:' || public.tutor_leave('$K')::text; select pg_sleep(1); commit" > "$T/leave$u" 2>&1 & done
wait
[ "$(left)" = 1 ] || fail 'both tutors left'
[ "$(cat "$T"/leave* | grep -c last_tutor)" = 1 ] || fail 'the second was not told'

# Whoever stays, both again, then both accounts deleted at once, as the account function does.
q -c "insert into public.shares (owner_id, member_id, role, scopes, ends_at) select '$K', u, 'editor', '{diabetes,reminders,stock,lists,goals}', public.tutors_end(m.birth) from public.minors m, unnest(array['$A', '$B']::uuid[]) u where m.user_id = '$K' on conflict do nothing;
  insert into public.guardianships (minor_id, tutor_id) values ('$K', '$A'), ('$K', '$B') on conflict do nothing"
[ "$(left)" = 2 ] || fail 'two tutors again'
for u in $A $B; do many "begin; delete from auth.users where id = '$u'; select pg_sleep(1); commit" > "$T/delete$u" 2>&1 || true & done
wait
[ "$(left)" = 1 ] || fail 'both accounts went'
[ "$(cat "$T"/delete* | grep -c 'last_tutor')" = 1 ] || fail 'the second deletion was not refused'

# One invitation, the digits confirmed twice at once.
S=$(q -c "select tutor_id from public.guardianships where minor_id = '$K'"); N=$([ "$S" = "$A" ] && echo "$B" || echo "$A")
q -c "insert into auth.users (id, email) values ('$N', '$N@test.invalid'); insert into public.profiles (user_id, name) values ('$N', 'N')"
r=$(many "begin; $(as "$S") select 'r:' || (r ->> 'id') || ':' || (r ->> 'code') from public.tutor_invite('$K', false) r; commit" | grep '^r:')
id=$(echo "$r" | cut -d: -f2); code=$(echo "$r" | cut -d: -f3)
d=$(many "begin; $(as "$N") select 'd:' || (public.tutor_code_accept('$code', 1) ->> 'confirm'); commit" | grep '^d:' | cut -d: -f2)
for i in 1 2; do many "begin; $(as "$S") select 'c:' || public.tutor_code_confirm('$id', '$d')::text; select pg_sleep(1); commit" > "$T/confirm$i" 2>&1 & done
wait
[ "$(cat "$T"/confirm* | grep -c '"ok"')" = 1 ] || fail 'confirmed twice'
[ "$(left)" = 2 ] || fail 'the new tutor'
echo 'ALL_OK races'
