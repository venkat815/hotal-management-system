import React, { useRef, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { getTodayIsoDate, validateBackupPayload } from '../utils/attendanceLogic';
import {
  downloadCsvFile,
  downloadJsonFile,
  exportToExcel,
} from '../utils/exporters';
import { ConfirmDialog } from './ConfirmDialog';

interface BackupRestoreViewProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
  onDataRestored: () => void;
}

interface ParsedBackupPreview {
  raw: Record<string, unknown>;
  exportedAt: string;
  departmentCount: number;
  employeeCount: number;
  attendanceCount: number;
  incentiveCount: number;
}

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({
  onNotify,
  onDataRestored,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [downloadingCsvBackup, setDownloadingCsvBackup] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ParsedBackupPreview | null>(
    null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const handleDownloadFullBackup = async () => {
    setDownloadingBackup(true);
    try {
      const backup = await apiRequest<Record<string, unknown>>('/api/backup/full');
      downloadJsonFile(
        backup,
        `Hotel_Thavasi_Full_Backup_${getTodayIsoDate()}.json`,
      );
      onNotify('success', 'Full Cloud Firestore JSON backup downloaded successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to download backup.',
      );
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleDownloadCsvBackup = async () => {
    setDownloadingCsvBackup(true);
    try {
      const res = await apiRequest<{
        dataset: string;
        rows: Record<string, string | number | null>[];
      }>('/api/backup/export/attendance');
      downloadCsvFile(
        res.rows,
        `Hotel_Thavasi_Attendance_Backup_${getTodayIsoDate()}.csv`,
      );
      onNotify(
        'success',
        `Downloaded CSV backup with ${res.rows.length} attendance record(s).`,
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to download CSV backup.',
      );
    } finally {
      setDownloadingCsvBackup(false);
    }
  };

  const handleExportDataset = async (
    dataset: 'employees' | 'attendance' | 'incentives',
    format: 'excel' | 'csv',
  ) => {
    const key = `${dataset}-${format}`;
    setExportingKey(key);
    try {
      const res = await apiRequest<{
        dataset: string;
        rows: Record<string, string | number | null>[];
      }>(`/api/backup/export/${dataset}`);
      const labelMap = {
        employees: 'Employees',
        attendance: 'Attendance',
        incentives: 'Incentive_Records',
      };
      if (format === 'csv') {
        downloadCsvFile(
          res.rows,
          `Hotel_Thavasi_${labelMap[dataset]}_${getTodayIsoDate()}.csv`,
        );
        onNotify(
          'success',
          `Exported ${res.rows.length} ${dataset} record(s) to CSV.`,
        );
      } else {
        await exportToExcel(
          [{ sheetName: labelMap[dataset], rows: res.rows }],
          `Hotel_Thavasi_${labelMap[dataset]}_${getTodayIsoDate()}.xlsx`,
        );
        onNotify(
          'success',
          `Exported ${res.rows.length} ${dataset} record(s) to Excel.`,
        );
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : `Failed to export ${dataset}.`,
      );
    } finally {
      setExportingKey(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = validateBackupPayload(parsed);
      if (!check.valid) {
        onNotify('error', check.error || 'Invalid backup file.');
        return;
      }
      const data = parsed.data as {
        departments: unknown[];
        employees: unknown[];
        attendance: unknown[];
        incentiveRecords: unknown[];
      };
      setPendingRestore({
        raw: parsed,
        exportedAt:
          typeof parsed.exportedAt === 'string'
            ? new Date(parsed.exportedAt).toLocaleString('en-IN')
            : 'Unknown timestamp',
        departmentCount: data.departments.length,
        employeeCount: data.employees.length,
        attendanceCount: data.attendance.length,
        incentiveCount: data.incentiveRecords.length,
      });
      setConfirmOpen(true);
    } catch {
      onNotify(
        'error',
        'Could not parse backup file. Please upload a valid JSON backup.',
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      const res = await apiRequest<{
        message: string;
        summary: {
          employeesRestored: number;
          attendanceRestored: number;
          incentivesRestored: number;
        };
      }>('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify(pendingRestore.raw),
      });
      onNotify(
        'success',
        `Restored ${res.summary.employeesRestored} employees, ${res.summary.attendanceRestored} attendance entries, and ${res.summary.incentivesRestored} incentive records.`,
      );
      setConfirmOpen(false);
      setPendingRestore(null);
      onDataRestored();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to restore backup.',
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B192C]">
          Backup &amp; Restore
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Download complete Cloud Firestore JSON or CSV backups, restore historical
          snapshots safely with confirmation, or export individual Excel and CSV
          datasets.
        </p>
      </div>

      {/* Primary Backup & Restore Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="w-10 h-10 rounded-lg bg-[#0B192C] text-white flex items-center justify-center mb-4">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B192C]">
              Download Database Backup (JSON / CSV)
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Export a full JSON snapshot of all 7 departments, active and archived
              employees, historical daily attendance records, ₹10 incentive
              transactions, and settings — or download a CSV register for quick
              spreadsheet review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadFullBackup}
              disabled={downloadingBackup}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {downloadingBackup
                  ? 'Preparing JSON...'
                  : 'Download Full JSON Backup'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsvBackup}
              disabled={downloadingCsvBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>
                {downloadingCsvBackup ? 'Preparing CSV...' : 'Download CSV Backup'}
              </span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#0B192C] flex items-center justify-center mb-4">
              <Upload className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B192C]">
              Restore Database Backup
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Upload a previously exported Hotel Thavasi JSON backup file. Every
              record is validated and summarized for your confirmation before
              restoring to Cloud Firestore.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              aria-label="Upload backup JSON file"
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Select Backup File to Restore</span>
            </button>
          </div>
        </div>
      </div>

      {/* Individual Dataset Exports (Excel & CSV) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Individual Dataset Exports (Excel &amp; CSV)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download clean Excel spreadsheets or CSV files for accounting, payroll
            review, or offline archiving.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Export Employee Data
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                All active &amp; archived staff with IDs, mobile numbers,
                departments, and joining dates.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportDataset('employees', 'excel')}
                disabled={exportingKey === 'employees-excel'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B192C] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {exportingKey === 'employees-excel' ? 'Exporting...' : 'Excel'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleExportDataset('employees', 'csv')}
                disabled={exportingKey === 'employees-csv'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {exportingKey === 'employees-csv' ? 'Exporting...' : 'CSV'}
                </span>
              </button>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Export Attendance Data
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Complete chronological register of Present, Leave, and Absent
                records.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportDataset('attendance', 'excel')}
                disabled={exportingKey === 'attendance-excel'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B192C] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {exportingKey === 'attendance-excel' ? 'Exporting...' : 'Excel'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleExportDataset('attendance', 'csv')}
                disabled={exportingKey === 'attendance-csv'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {exportingKey === 'attendance-csv' ? 'Exporting...' : 'CSV'}
                </span>
              </button>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Export Incentive Data
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Every daily ₹10 incentive transaction linked to employee ID and
                date.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportDataset('incentives', 'excel')}
                disabled={exportingKey === 'incentives-excel'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B192C] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>
                  {exportingKey === 'incentives-excel' ? 'Exporting...' : 'Excel'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleExportDataset('incentives', 'csv')}
                disabled={exportingKey === 'incentives-csv'}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {exportingKey === 'incentives-csv' ? 'Exporting...' : 'CSV'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Database Restore"
        description={
          pendingRestore
            ? `This will replace current employee, attendance, and incentive records in Cloud Firestore with the backup exported on ${pendingRestore.exportedAt} (${pendingRestore.departmentCount} departments, ${pendingRestore.employeeCount} employees, ${pendingRestore.attendanceCount} attendance records, ${pendingRestore.incentiveCount} incentive records). Historical rates inside the backup will be preserved. Proceed?`
            : ''
        }
        confirmLabel="Restore Backup Now"
        tone="primary"
        busy={restoring}
        onCancel={() => {
          setConfirmOpen(false);
          setPendingRestore(null);
        }}
        onConfirm={handleConfirmRestore}
      />
    </div>
  );
};
