import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface ExportRow {
  id: string;
  occurredOn: string;
  merchant: string;
  categoryId: string;
  kind: string;
  amountMinor: string;
  currency: string;
}

export function ExportPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace } = useWorkspace();
  const [rows, setRows] = useState<ExportRow[]>([]);
  const [filteredCount, setFilteredCount] = useState(0);
  const [fullPeriodCount, setFullPeriodCount] = useState(0);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<{
      filteredCount: number;
      fullPeriodCount: number;
      exportRows: ExportRow[];
    }>(`/api/v1/reports?workspaceId=${activeWorkspace.id}`).then((res) => {
      setRows(res.exportRows);
      setFilteredCount(res.filteredCount);
      setFullPeriodCount(res.fullPeriodCount);
    });
  }, [activeWorkspace]);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsv = () => {
    const csv = Papa.unparse(rows);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'spendlog-export.csv');
  };

  const handleXlsx = () => {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    downloadBlob(
      new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      'spendlog-export.xlsx'
    );
  };

  const handlePdf = () => {
    const doc = new jsPDF();
    doc.text(`SpendLog Export (${activeWorkspace?.name ?? 'Personal'})`, 14, 16);
    autoTable(doc, {
      startY: 22,
      head: [['Date', 'Merchant', 'Category', 'Type', 'Minor Units']],
      body: rows.map((r) => [r.occurredOn, r.merchant, r.categoryId, r.kind, r.amountMinor]),
    });
    doc.save('spendlog-export.pdf');
  };

  const handleJson = () => {
    const json = JSON.stringify({ workspace: activeWorkspace?.name, count: rows.length, rows }, null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), 'spendlog-export.json');
  };

  return (
    <Shell title="Export" subtitle={`Previewing ${filteredCount} of ${fullPeriodCount} entries`} onAddClick={onOpenAdd}>
      <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-5 max-w-[640px]">
        <p className="text-[14px] text-[#586D67]">
          Portable exports escape spreadsheet formulas automatically. Encrypted full backups are managed separately in Settings → Data.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button type="button" onClick={handleCsv} className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-1.5">
            <Download className="w-4 h-4" /> CSV
          </button>
          <button type="button" onClick={handleXlsx} className="min-h-[44px] px-4 rounded-[12px] bg-[#E5F7EF] text-[#00745B] font-semibold text-[14px] inline-flex items-center justify-center gap-1.5">
            <Download className="w-4 h-4" /> XLSX
          </button>
          <button type="button" onClick={handlePdf} className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] text-[#123D34] font-semibold text-[14px] inline-flex items-center justify-center gap-1.5">
            <Download className="w-4 h-4" /> PDF
          </button>
          <button type="button" onClick={handleJson} className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] text-[#123D34] font-semibold text-[14px] inline-flex items-center justify-center gap-1.5">
            <Download className="w-4 h-4" /> JSON
          </button>
        </div>
      </div>
    </Shell>
  );
}
