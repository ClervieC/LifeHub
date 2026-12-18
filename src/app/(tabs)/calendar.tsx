import { CalendarScreen } from '@/core/agenda';
import { MODULES } from '@/modules/registry';

export default function CalendarRoute() {
  return <CalendarScreen modules={MODULES} />;
}
