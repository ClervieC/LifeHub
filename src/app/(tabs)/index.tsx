import { TodayScreen } from '@/core/agenda';
import { MODULES } from '@/modules/registry';

export default function TodayRoute() {
  return <TodayScreen modules={MODULES} />;
}
