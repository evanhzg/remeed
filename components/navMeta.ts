import type { IconName } from '@/components/ui';
import { tsu } from '@/lib/i18n';
import { NAV_HREF, type NavId } from '@/lib/navPrefs';

export const NAV_META: Record<NavId, { label: string; hint: string; icon: IconName; iconOn: IconName; href: (typeof NAV_HREF)[NavId] }> = {
  today: { label: tsu.sections.today, hint: tsu.sectionHints.today, icon: 'sunny-outline', iconOn: 'sunny', href: NAV_HREF.today },
  stock: { label: tsu.sections.stock, hint: tsu.sectionHints.stock, icon: 'cube-outline', iconOn: 'cube', href: NAV_HREF.stock },
  plan: { label: tsu.sections.plan, hint: tsu.sectionHints.plan, icon: 'calendar-outline', iconOn: 'calendar', href: NAV_HREF.plan },
  follow: { label: tsu.sections.follow, hint: tsu.sectionHints.follow, icon: 'pulse-outline', iconOn: 'pulse', href: NAV_HREF.follow },
  goals: { label: tsu.sections.goals, hint: tsu.sectionHints.goals, icon: 'flag-outline', iconOn: 'flag', href: NAV_HREF.goals },
  groceries: { label: tsu.sections.groceries, hint: tsu.sectionHints.groceries, icon: 'cart-outline', iconOn: 'cart', href: NAV_HREF.groceries },
};
