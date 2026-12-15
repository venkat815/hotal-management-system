import React, { useState } from 'react';
import { CalendarCheck, UserPlus, Users } from 'lucide-react';
import type {
  ActiveRoute,
  AppSettings,
  DepartmentItem,
  EmployeeRow,
} from '../types/app';
import { DailyAttendanceView } from './DailyAttendanceView';
import { EmployeeFormModal } from './EmployeeFormModal';
import { EmployeesView } from './EmployeesView';
import type {
  ActionEffectType,
  EffectOrigin,
} from '../utils/effectAnimations';
import type { FoodAnimationCategory } from '../utils/shortcutsAndAnimations';

interface DepartmentWorkspaceViewProps {
  department: DepartmentItem;
  departments: DepartmentItem[];
  settings: AppSettings;
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onTriggerFoodAnimation?: (category: FoodAnimationCategory) => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
}

export const DepartmentWorkspaceView: React.FC<DepartmentWorkspaceViewProps> = ({
  department,
  departments,
  settings,
  onNavigate,
  onNotify,
  onTriggerFoodAnimation,
  onTriggerActionEffect,
}) => {
  const [activeTab, setActiveTab] = useState<'attendance' | 'employees'>(
    'attendance',
  );
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const handleEmployeeSaved = (emp: EmployeeRow) => {
    onNotify('success', `Added ${emp.name} (${emp.employeeCode}) to ${department.name}.`);
    setRefreshSignal((n) => n + 1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C]">
            {department.name} Department
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Mark daily attendance with one-click Mark All Present or manage staff
            records for {department.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label={`${department.name} workspace sections`}
            className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'attendance'}
              onClick={() => setActiveTab('attendance')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'attendance'
                  ? 'bg-white text-[#0B192C] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>Daily Attendance</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'employees'}
              onClick={() => setActiveTab('employees')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'employees'
                  ? 'bg-white text-[#0B192C] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Manage Staff</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {activeTab === 'attendance' ? (
        <DailyAttendanceView
          settings={settings}
          departments={departments}
          fixedDepartment={department}
          onNavigate={onNavigate}
          onNotify={onNotify}
          onRequestAddEmployee={() => setAddModalOpen(true)}
          onTriggerFoodAnimation={onTriggerFoodAnimation}
          onTriggerActionEffect={onTriggerActionEffect}
          refreshSignal={refreshSignal}
        />
      ) : (
        <EmployeesView
          key={`${department.id}-${refreshSignal}`}
          settings={settings}
          departments={departments}
          fixedDepartment={department}
          onNavigate={onNavigate}
          onNotify={onNotify}
          onTriggerFoodAnimation={onTriggerFoodAnimation}
          onTriggerActionEffect={onTriggerActionEffect}
        />
      )}

      <EmployeeFormModal
        open={addModalOpen}
        departments={departments}
        defaultDepartmentId={department.id}
        onTriggerFoodAnimation={onTriggerFoodAnimation}
        onTriggerActionEffect={onTriggerActionEffect}
        onClose={() => setAddModalOpen(false)}
        onSaved={handleEmployeeSaved}
      />
    </div>
  );
};
