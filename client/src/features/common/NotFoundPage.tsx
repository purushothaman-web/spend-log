import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Shell } from '../../app/Shell';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <Shell title="Page not found" subtitle="The requested route does not exist">
      <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-8 max-w-[520px] space-y-4">
        <p className="text-[14px] text-[#586D67]">
          Return to your Overview or go back to the previous screen with your active workspace intact.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] font-semibold text-[14px] inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Go back
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
          >
            Return to Overview
          </button>
        </div>
      </div>
    </Shell>
  );
}
