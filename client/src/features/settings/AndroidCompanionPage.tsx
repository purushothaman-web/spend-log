import { Smartphone } from 'lucide-react';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { SettingsNav } from './SettingsNav';

export function AndroidCompanionPage() {
  const { activeWorkspace } = useWorkspace();
  return (
    <Shell title="Android Companion" subtitle="Offline-first native Kotlin client status and sync">
      <SettingsNav />
      <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3 max-w-[680px]">
        <div className="flex items-center gap-2.5 text-[#00745B]">
          <Smartphone className="w-5 h-5" aria-hidden="true" />
          <h2 className="text-[19px] font-bold text-[#123D34]">Device capabilities & sync</h2>
        </div>
        <p className="text-[14px] text-[#586D67]">
          Web operates online against the shared ledger. Native Android stores entries offline in Room and synchronizes via{' '}
          <code className="font-mono text-[13px]">/api/v1/sync/*</code> for workspace <strong>{activeWorkspace?.name}</strong>.
        </p>
        <p className="text-[13px] text-[#586D67]">
          Payment notification detection, biometric lock, camera OCR, and home-screen widgets are configured directly on the Android device.
        </p>
      </section>
    </Shell>
  );
}
