import { Link } from 'react-router-dom';
import { Shell } from '../../app/Shell';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';

export function DestinationPlaceholder({
  title,
  subtitle,
  phase,
}: {
  title: string;
  subtitle: string;
  phase: string;
}) {
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();

  return (
    <Shell title={title} subtitle={subtitle}>
      <div className="space-y-5">
        {user && !user.onboardingCompleted && !user.onboardingSkipped && (
          <div className="bg-[#E5F7EF] border border-[#29C491]/40 rounded-[18px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-[16px] font-bold text-[#123D34]">Complete your workspace setup</h2>
              <p className="text-[13px] text-[#586D67]">
                Configure your income pattern and cycle start day for accurate daily allowance.
              </p>
            </div>
            <Link
              to="/onboarding"
              className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px] inline-flex items-center justify-center"
            >
              Finish setup
            </Link>
          </div>
        )}

        <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-2">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[#00745B]">
            Workspace: {activeWorkspace?.name ?? 'Personal'} · {activeWorkspace?.currency ?? 'INR'}
          </p>
          <p className="text-[14px] text-[#586D67]">
            This destination is wired into the SpendLog shell and will be populated in {phase}.
          </p>
        </div>
      </div>
    </Shell>
  );
}
