import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface RuleItem {
  id: string;
  name: string;
  merchantPattern: string;
  assignCategoryId: string;
  priority: number;
  enabled: boolean;
}

export function RulesPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace } = useWorkspace();
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState('');
  const [category, setCategory] = useState('food');
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const loadRules = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ rules: RuleItem[] }>(`/api/v1/rules?workspaceId=${activeWorkspace.id}`);
    setRules(res.rules);
  };

  useEffect(() => {
    loadRules();
  }, [activeWorkspace]);

  const handlePreview = async () => {
    if (!activeWorkspace || !pattern) return;
    const res = await apiRequest<{ matchedCount: number }>('/api/v1/rules/preview', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        merchantPattern: pattern,
        assignCategoryId: category,
      }),
    });
    setPreviewCount(res.matchedCount);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await apiRequest('/api/v1/rules', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        name: name || `${pattern} → ${category}`,
        merchantPattern: pattern,
        assignCategoryId: category,
        priority: 100,
      }),
    });
    setName('');
    setPattern('');
    setPreviewCount(null);
    await loadRules();
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/api/v1/rules/${id}`, { method: 'DELETE' });
    await loadRules();
  };

  return (
    <Shell title="Rules" subtitle="Priority-ordered merchant categorization and automation rules" onAddClick={onOpenAdd}>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
          <h2 className="text-[19px] font-bold">New rule</h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <input
              type="text"
              placeholder="Rule name (e.g. A2B as Food)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <input
              type="text"
              required
              placeholder="Merchant contains (e.g. A2B)"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <input
              type="text"
              required
              placeholder="Assign category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handlePreview}
                className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] text-[14px] font-semibold"
              >
                Preview matches
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white text-[14px] font-semibold"
              >
                Save rule
              </button>
            </div>
            {previewCount !== null && (
              <p className="text-[13px] text-[#00745B] font-semibold">
                Matches {previewCount} existing transaction(s).
              </p>
            )}
          </form>
        </section>

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3">
          <h2 className="text-[19px] font-bold">Active rules</h2>
          {rules.length === 0 ? (
            <p className="text-[14px] text-[#586D67]">No custom rules configured yet.</p>
          ) : (
            <ul className="divide-y divide-[#DFE8E4]">
              {rules.map((r) => (
                <li key={r.id} className="py-3 flex items-center justify-between gap-3 text-[14px]">
                  <div>
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-[12px] text-[#586D67]">
                      Matches &ldquo;{r.merchantPattern}&rdquo; → {r.assignCategoryId} (Priority {r.priority})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(r.id)}
                    aria-label={`Delete rule ${r.name}`}
                    className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-[#B91C1C]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
