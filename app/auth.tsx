import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Body, Button, Card, Muted, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { finishSignIn } from '@/lib/auth';
import { tauth } from '@/lib/i18n';

/** Back from Google, Facebook or SimpleLogin: the session is made here, then on to where the person was. */
export default function AuthReturn() {
  const c = usePalette();
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const [problem, setProblem] = useState('');
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    finishSignIn(params).then(
      (back) => router.replace(back as Href),
      (e: unknown) => {
        const code = (e as { code?: string }).code ?? '';
        setProblem(code === 'email_signup_closed' || /email_signup_closed/.test(String((e as Error).message)) ? tauth.closed : code === 'access_denied' ? tauth.denied : tauth.failed);
      },
    );
  }, [params]);
  return (
    <Screen>
      <Card style={{ gap: space.md, marginTop: space.xl }}>
        {problem ? (
          <>
            <Body testID="auth-problem" style={{ color: c.danger }}>{problem}</Body>
            <Button icon="arrow-back-outline" label={tauth.back} onPress={() => router.replace('/settings/account')} />
          </>
        ) : (
          <>
            <ActivityIndicator color={c.accent} />
            <Muted style={{ textAlign: 'center' }}>{tauth.finishing}</Muted>
          </>
        )}
      </Card>
    </Screen>
  );
}
