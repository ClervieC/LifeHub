import { BackupScreen } from '@/core/backup';
import { MODULES } from '@/modules/registry';

export default function BackupRoute() {
  return <BackupScreen modules={MODULES} />;
}
