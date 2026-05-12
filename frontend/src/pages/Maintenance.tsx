import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import apiClient from '../api/client'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import StatCard from '../components/StatCard'
import { PageSkeleton } from '../components/LoadingSkeleton'

interface MaintenancePlan {
  id: number
  plan_no: string
  vehicle_id: number
  plate_number: string
  plan_type: string
  maintenance_type: string
  maintenance_item: string
  interval_mileage: number
  interval_days: number
  last_mileage: number
  last_maintenance_date: string
  next_mileage: number
  next_maintenance_date: string
  estimated_cost: number
  status: string
}

interface MaintenanceReminder {
  id: number
  reminder_no: string
  vehicle_id: number
  plate_number: string
  plan_id: number
  maintenance_type: string
  maintenance_item: string
  trigger_type: string
  current_mileage: number
  threshold_mileage: number
  due_date: string
  estimated_cost: number
  priority: string
  status: string
}

interface Vehicle {
  id: number
  plate_number: string
  mileage: number
}

interface MaintenanceStats {
  pending_reminders: number
  urgent_reminders: number
  active_plans: number
  monthly_maintenance_cost: number
  reminder_by_type: { name: string; value: number }[]
  monthly_maintenance_costs: { name: string; value: number }[]
}

const planTypeMap: Record<string, string> = {
  mileage: '按里程',
  time: '按时间',
  both: '里程+时间',
}

const priorityMap: Record<string, { label: string; color: string }> = {
  low: { label: '低', color: 'bg-green-100 text-green-700' },
  medium: { label: '中', color: 'bg-yellow-100 text-yellow-700' },
  high: { label: '高', color: 'bg-orange-100 text-orange-700' },
  urgent: { label: '紧急', color: 'bg-red-100 text-red-700' },
}

const statusMap: Record<string, { label: string; color: string }> = {
  pending: { label: '待处理', color: 'bg-yellow-100 text-yellow-700' },
  in_progress: { label: '处理中', color: 'bg-blue-100 text-blue-700' },
  completed: { label: '已完成', color: 'bg-green-100 text-green-700' },
  dismissed: { label: '已忽略', color: 'bg-gray-100 text-gray-700' },
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444']

export default function Maintenance() {
  const [activeTab, setActiveTab] = useState<'plans' | 'reminders' | 'stats'>('reminders')
  const [plans, setPlans] = useState<MaintenancePlan[]>([])
  const [reminders, setReminders] = useState<MaintenanceReminder[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [stats, setStats] = useState<MaintenanceStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [planModalOpen, setPlanModalOpen] = useState(false)
  const [reminderModalOpen, setReminderModalOpen] = useState(false)
  const [selectedReminder, setSelectedReminder] = useState<MaintenanceReminder | null>(null)
  const [planForm, setPlanForm] = useState({
    vehicle_id: '',
    plan_type: 'mileage',
    maintenance_type: '',
    maintenance_item: '',
    interval_mileage: '',
    interval_days: '',
    last_mileage: '',
    last_maintenance_date: '',
    estimated_cost: '',
    remark: '',
  })
  const [reminderForm, setReminderForm] = useState({
    status: 'pending',
    remark: '',
  })

  useEffect(() => {
    fetchData()
  }, [activeTab])

  const fetchData = async () => {
    try {
      setLoading(true)
      const promises: Promise<unknown>[] = [apiClient.get('/vehicles')]
      
      if (activeTab === 'plans' || activeTab === 'reminders') {
        promises.push(apiClient.get('/maintenance-plans'))
        promises.push(apiClient.get('/maintenance-reminders'))
      }
      
      if (activeTab === 'stats') {
        promises.push(apiClient.get('/statistics/maintenance'))
      }
      
      const results = await Promise.all(promises)
      
      let idx = 0
      if (results[idx] && (results[idx] as { data: { code: number; data: Vehicle[] } }).data.code === 200) {
        setVehicles((results[idx] as { data: { code: number; data: Vehicle[] } }).data.data || [])
      }
      idx++
      
      if (activeTab === 'plans' || activeTab === 'reminders') {
        if (results[idx] && (results[idx] as { data: { code: number; data: MaintenancePlan[] } }).data.code === 200) {
          setPlans((results[idx] as { data: { code: number; data: MaintenancePlan[] } }).data.data || [])
        }
        idx++
        
        if (results[idx] && (results[idx] as { data: { code: number; data: MaintenanceReminder[] } }).data.code === 200) {
          setReminders((results[idx] as { data: { code: number; data: MaintenanceReminder[] } }).data.data || [])
        }
        idx++
      }
      
      if (activeTab === 'stats') {
        if (results[idx] && (results[idx] as { data: { code: number; data: MaintenanceStats } }).data.code === 200) {
          setStats((results[idx] as { data: { code: number; data: MaintenanceStats } }).data.data)
        }
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCheckReminders = async () => {
    try {
      const res = await apiClient.post('/maintenance-plans/check')
      if (res.data.code === 200) {
        toast.success(`检查完成，生成 ${res.data.data.created_reminders} 条提醒`)
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await apiClient.post('/maintenance-plans', {
        ...planForm,
        interval_mileage: parseFloat(planForm.interval_mileage) || 0,
        interval_days: parseInt(planForm.interval_days) || 0,
        last_mileage: parseFloat(planForm.last_mileage) || 0,
        estimated_cost: parseFloat(planForm.estimated_cost) || 0,
      })
      if (res.data.code === 200) {
        toast.success('创建成功')
        setPlanModalOpen(false)
        setPlanForm({
          vehicle_id: '',
          plan_type: 'mileage',
          maintenance_type: '',
          maintenance_item: '',
          interval_mileage: '',
          interval_days: '',
          last_mileage: '',
          last_maintenance_date: '',
          estimated_cost: '',
          remark: '',
        })
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const handleReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedReminder) return
    try {
      const res = await apiClient.put(`/maintenance-reminders/${selectedReminder.id}`, reminderForm)
      if (res.data.code === 200) {
        toast.success('更新成功')
        setReminderModalOpen(false)
        setSelectedReminder(null)
        setReminderForm({ status: 'pending', remark: '' })
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const openReminderModal = (reminder: MaintenanceReminder) => {
    setSelectedReminder(reminder)
    setReminderForm({ status: reminder.status, remark: '' })
    setReminderModalOpen(true)
  }

  const planColumns = [
    { key: 'plan_no', title: '计划编号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'plan_type', title: '计划类型', render: (value: unknown) => <>{planTypeMap[value as string] || value}</> },
    { key: 'maintenance_type', title: '维保类型' },
    { key: 'maintenance_item', title: '维保项目' },
    { key: 'interval_mileage', title: '间隔里程(km)', render: (value: unknown) => <>{Number(value) > 0 ? value : '-'}</> },
    { key: 'next_mileage', title: '下次里程(km)', render: (value: unknown) => <>{Number(value) > 0 ? value : '-'}</> },
    { key: 'next_maintenance_date', title: '下次日期', render: (value: unknown) => <>{value || '-'}</> },
    {
      key: 'status',
      title: '状态',
      render: (value: unknown) => (
        <span className={value === 'active' ? 'text-green-600' : 'text-gray-500'}>
          {value === 'active' ? '启用' : '停用'}
        </span>
      ),
    },
  ]

  const reminderColumns = [
    { key: 'reminder_no', title: '提醒编号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'maintenance_type', title: '维保类型' },
    { key: 'maintenance_item', title: '维保项目' },
    {
      key: 'priority',
      title: '优先级',
      render: (value: unknown) => (
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${priorityMap[value as string]?.color || ''}`}>
          {priorityMap[value as string]?.label || String(value)}
        </span>
      ),
    },
    {
      key: 'trigger_type',
      title: '触发方式',
      render: (value: unknown) => <>{value === 'mileage' ? '里程提醒' : '时间提醒'}</>,
    },
    { key: 'due_date', title: '到期日期', render: (value: unknown) => <>{value || '-'}</> },
    {
      key: 'estimated_cost',
      title: '预估费用',
      render: (value: unknown) => <span className="text-orange-600">¥{Number(value).toFixed(2)}</span>,
    },
    {
      key: 'status',
      title: '状态',
      render: (value: unknown) => (
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${statusMap[value as string]?.color || ''}`}>
          {statusMap[value as string]?.label || String(value)}
        </span>
      ),
    },
    {
      key: 'action',
      title: '操作',
      render: (_: unknown, record: MaintenanceReminder) => (
        <button
          onClick={() => openReminderModal(record)}
          className="text-primary-600 hover:text-primary-700 text-sm font-medium"
        >
          处理
        </button>
      ),
    },
  ]

  if (loading && activeTab === 'stats') {
    return <PageSkeleton />
  }

  const typeData = stats?.reminder_by_type?.length ? stats.reminder_by_type : []
  const costData = stats?.monthly_maintenance_costs?.length ? stats.monthly_maintenance_costs : []

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">维保管理</h1>
        <div className="flex gap-3">
          {activeTab === 'reminders' && (
            <button
              onClick={handleCheckReminders}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-sm"
            >
              🔄 检查提醒
            </button>
          )}
          {activeTab === 'plans' && (
            <button
              onClick={() => setPlanModalOpen(true)}
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors shadow-sm"
            >
              + 新增计划
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-1 inline-flex gap-1">
        {[
          { key: 'reminders', label: '维护提醒', icon: '🔔' },
          { key: 'plans', label: '维保计划', icon: '📋' },
          { key: 'stats', label: '统计分析', icon: '📊' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as 'plans' | 'reminders' | 'stats')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === tab.key
                ? 'bg-primary-600 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'stats' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="待处理提醒"
              value={stats?.pending_reminders || 0}
              icon="🔔"
              color="yellow"
            />
            <StatCard
              title="紧急提醒"
              value={stats?.urgent_reminders || 0}
              icon="🚨"
              color="red"
            />
            <StatCard
              title="活跃计划"
              value={stats?.active_plans || 0}
              icon="📋"
              color="blue"
            />
            <StatCard
              title="本月维保费用"
              value={`¥${(stats?.monthly_maintenance_cost || 0).toFixed(2)}`}
              icon="💰"
              color="green"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-4">月度维保费用趋势</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={costData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip formatter={(value: number) => [`¥${value.toFixed(2)}`, '费用']} />
                  <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-xl shadow-sm p-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-4">待处理提醒类型分布</h3>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={typeData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={90}
                    dataKey="value"
                    label={({ name, percent }) =>
                      `${name} ${(percent * 100).toFixed(0)}%`
                    }
                  >
                    {typeData.map((_, index) => (
                      <Cell key={index} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'plans' && (
        <DataTable columns={planColumns} data={plans} loading={loading} />
      )}

      {activeTab === 'reminders' && (
        <DataTable columns={reminderColumns} data={reminders} loading={loading} />
      )}

      <Modal isOpen={planModalOpen} onClose={() => setPlanModalOpen(false)} title="新增维保计划">
        <form onSubmit={handlePlanSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">选择车辆</label>
              <select
                value={planForm.vehicle_id}
                onChange={(e) => setPlanForm({ ...planForm, vehicle_id: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                required
              >
                <option value="">请选择</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate_number} (当前里程: {v.mileage}km)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">计划类型</label>
              <select
                value={planForm.plan_type}
                onChange={(e) => setPlanForm({ ...planForm, plan_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              >
                <option value="mileage">按里程</option>
                <option value="time">按时间</option>
                <option value="both">里程+时间</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">维保类型</label>
              <input
                type="text"
                value={planForm.maintenance_type}
                onChange={(e) => setPlanForm({ ...planForm, maintenance_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="如：常规保养、大保养"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">维保项目</label>
              <input
                type="text"
                value={planForm.maintenance_item}
                onChange={(e) => setPlanForm({ ...planForm, maintenance_item: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="如：更换机油、机滤"
                required
              />
            </div>
            {(planForm.plan_type === 'mileage' || planForm.plan_type === 'both') && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">间隔里程(km)</label>
                  <input
                    type="number"
                    value={planForm.interval_mileage}
                    onChange={(e) => setPlanForm({ ...planForm, interval_mileage: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                    placeholder="如：5000"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">上次里程(km)</label>
                  <input
                    type="number"
                    value={planForm.last_mileage}
                    onChange={(e) => setPlanForm({ ...planForm, last_mileage: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                    placeholder="上次维保里程"
                  />
                </div>
              </>
            )}
            {(planForm.plan_type === 'time' || planForm.plan_type === 'both') && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">间隔天数</label>
                  <input
                    type="number"
                    value={planForm.interval_days}
                    onChange={(e) => setPlanForm({ ...planForm, interval_days: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                    placeholder="如：180"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">上次维保日期</label>
                  <input
                    type="date"
                    value={planForm.last_maintenance_date}
                    onChange={(e) => setPlanForm({ ...planForm, last_maintenance_date: e.target.value })}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">预估费用(元)</label>
              <input
                type="number"
                step="0.01"
                value={planForm.estimated_cost}
                onChange={(e) => setPlanForm({ ...planForm, estimated_cost: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">备注</label>
              <textarea
                value={planForm.remark}
                onChange={(e) => setPlanForm({ ...planForm, remark: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                rows={2}
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => setPlanModalOpen(false)}
              className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
            >
              确定
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={reminderModalOpen} onClose={() => setReminderModalOpen(false)} title="处理维护提醒">
        <form onSubmit={handleReminderSubmit} className="space-y-4">
          {selectedReminder && (
            <div className="bg-gray-50 rounded-lg p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-gray-500">提醒编号：</span>
                <span className="font-medium">{selectedReminder.reminder_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">车牌号：</span>
                <span className="font-medium">{selectedReminder.plate_number}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">维保类型：</span>
                <span className="font-medium">{selectedReminder.maintenance_type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">维保项目：</span>
                <span className="font-medium">{selectedReminder.maintenance_item}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">预估费用：</span>
                <span className="font-medium text-orange-600">¥{Number(selectedReminder.estimated_cost).toFixed(2)}</span>
              </div>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">处理状态</label>
            <select
              value={reminderForm.status}
              onChange={(e) => setReminderForm({ ...reminderForm, status: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
            >
              <option value="pending">待处理</option>
              <option value="in_progress">处理中</option>
              <option value="completed">已完成</option>
              <option value="dismissed">忽略</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">处理备注</label>
            <textarea
              value={reminderForm.remark}
              onChange={(e) => setReminderForm({ ...reminderForm, remark: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              rows={2}
              placeholder="填写处理说明..."
            />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => setReminderModalOpen(false)}
              className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
            >
              确定
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
