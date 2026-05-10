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
  plan_name: string
  maintenance_type: string
  description: string
  interval_mileage: number
  last_mileage: number
  next_mileage: number
  current_mileage: number
  remaining_mileage: number
  estimated_cost: number
  status: string
}

interface MaintenanceReminder {
  id: number
  reminder_no: string
  plan_id: number
  vehicle_id: number
  plate_number: string
  plan_name: string
  maintenance_type: string
  current_mileage: number
  due_mileage: number
  remaining_mileage: number
  urgency: string
  status: string
  estimated_cost: number
  actual_cost: number
  completed_date: string
}

interface MaintenanceStats {
  total_plans: number
  pending_reminders: number
  in_progress_reminders: number
  completed_reminders: number
  overdue_reminders: number
  high_reminders: number
  monthly_costs: { name: string; value: number }[]
  urgency_distribution: { name: string; value: number }[]
}

interface Vehicle {
  id: number
  plate_number: string
  mileage: number
}

const maintenanceTypeMap: Record<string, string> = {
  routine: '常规保养',
  major: '大保养',
  inspection: '安全检查',
  other: '其他',
}

const urgencyMap: Record<string, { label: string; color: string }> = {
  overdue: { label: '已过期', color: 'bg-red-100 text-red-700' },
  high: { label: '紧急', color: 'bg-orange-100 text-orange-700' },
  medium: { label: '中等', color: 'bg-yellow-100 text-yellow-700' },
  low: { label: '正常', color: 'bg-green-100 text-green-700' },
}

const statusMap: Record<string, { label: string; color: string }> = {
  pending: { label: '待处理', color: 'bg-gray-100 text-gray-700' },
  in_progress: { label: '进行中', color: 'bg-blue-100 text-blue-700' },
  completed: { label: '已完成', color: 'bg-green-100 text-green-700' },
  dismissed: { label: '已忽略', color: 'bg-gray-100 text-gray-500' },
}

const planStatusMap: Record<string, { label: string; color: string }> = {
  active: { label: '启用', color: 'bg-green-100 text-green-700' },
  inactive: { label: '停用', color: 'bg-gray-100 text-gray-500' },
  completed: { label: '已完成', color: 'bg-blue-100 text-blue-700' },
}

const COLORS = ['#ef4444', '#f59e0b', '#eab308', '#10b981']

export default function Maintenance() {
  const [activeTab, setActiveTab] = useState<'plans' | 'reminders'>('plans')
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
    plan_name: '',
    maintenance_type: 'routine',
    description: '',
    interval_mileage: '',
    estimated_cost: '',
    status: 'active',
  })
  const [reminderForm, setReminderForm] = useState({
    status: 'in_progress',
    actual_cost: '',
    remark: '',
  })

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      setLoading(true)
      const [plansRes, remindersRes, vehiclesRes, statsRes] = await Promise.all([
        apiClient.get('/maintenance-plans'),
        apiClient.get('/maintenance-reminders'),
        apiClient.get('/vehicles'),
        apiClient.get('/maintenance/statistics'),
      ])
      if (plansRes.data.code === 200) setPlans(plansRes.data.data || [])
      if (remindersRes.data.code === 200) setReminders(remindersRes.data.data || [])
      if (vehiclesRes.data.code === 200) setVehicles(vehiclesRes.data.data || [])
      if (statsRes.data.code === 200) setStats(statsRes.data.data)
    } finally {
      setLoading(false)
    }
  }

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await apiClient.post('/maintenance-plans', {
        ...planForm,
        interval_mileage: parseFloat(planForm.interval_mileage),
        estimated_cost: parseFloat(planForm.estimated_cost) || 0,
      })
      if (res.data.code === 200) {
        toast.success('创建成功')
        setPlanModalOpen(false)
        setPlanForm({
          vehicle_id: '',
          plan_name: '',
          maintenance_type: 'routine',
          description: '',
          interval_mileage: '',
          estimated_cost: '',
          status: 'active',
        })
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const handleCheckMileage = async () => {
    try {
      const res = await apiClient.post('/maintenance/check-mileage')
      if (res.data.code === 200) {
        toast.success(`检查完成，生成 ${res.data.data.created_count} 条提醒`)
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const handleUpdateReminder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedReminder) return
    try {
      const res = await apiClient.put(`/maintenance-reminders/${selectedReminder.id}`, {
        ...reminderForm,
        actual_cost: parseFloat(reminderForm.actual_cost) || 0,
      })
      if (res.data.code === 200) {
        toast.success('更新成功')
        setReminderModalOpen(false)
        setSelectedReminder(null)
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const handleDeletePlan = async (id: number) => {
    if (!confirm('确定要删除此维保计划吗？')) return
    try {
      const res = await apiClient.delete(`/maintenance-plans/${id}`)
      if (res.data.code === 200) {
        toast.success('删除成功')
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const openReminderModal = (reminder: MaintenanceReminder) => {
    setSelectedReminder(reminder)
    setReminderForm({
      status: reminder.status,
      actual_cost: String(reminder.actual_cost || 0),
      remark: '',
    })
    setReminderModalOpen(true)
  }

  const planColumns = [
    { key: 'plan_no', title: '计划编号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'plan_name', title: '计划名称' },
    {
      key: 'maintenance_type',
      title: '类型',
      render: (value: unknown) => <>{maintenanceTypeMap[value as string] || value}</>,
    },
    {
      key: 'interval_mileage',
      title: '间隔里程',
      render: (value: unknown) => <>{Number(value).toLocaleString()} km</>,
    },
    {
      key: 'current_mileage',
      title: '当前里程',
      render: (value: unknown) => <>{Number(value).toLocaleString()} km</>,
    },
    {
      key: 'remaining_mileage',
      title: '剩余里程',
      render: (value: unknown) => {
        const v = Number(value)
        return (
          <span className={v <= 500 ? 'text-red-600 font-medium' : ''}>
            {v.toLocaleString()} km
          </span>
        )
      },
    },
    {
      key: 'estimated_cost',
      title: '预估费用',
      render: (value: unknown) => <span className="text-orange-600">¥{Number(value).toFixed(2)}</span>,
    },
    {
      key: 'status',
      title: '状态',
      render: (value: unknown) => {
        const status = planStatusMap[value as string]
        return (
          <span className={`px-2 py-1 rounded-full text-xs ${status?.color}`}>
            {status?.label || String(value)}
          </span>
        )
      },
    },
    {
      key: 'actions',
      title: '操作',
      render: (_value: unknown, record: MaintenancePlan) => (
        <div className="flex gap-2">
          <button
            onClick={() => handleDeletePlan(record.id)}
            className="text-red-500 hover:text-red-700 text-sm"
          >
            删除
          </button>
        </div>
      ),
    },
  ]

  const reminderColumns = [
    { key: 'reminder_no', title: '提醒编号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'plan_name', title: '维保项目' },
    {
      key: 'urgency',
      title: '紧急程度',
      render: (value: unknown) => {
        const urgency = urgencyMap[value as string]
        return (
          <span className={`px-2 py-1 rounded-full text-xs ${urgency?.color}`}>
            {urgency?.label || String(value)}
          </span>
        )
      },
    },
    {
      key: 'remaining_mileage',
      title: '剩余里程',
      render: (value: unknown) => <>{Number(value).toLocaleString()} km</>,
    },
    {
      key: 'estimated_cost',
      title: '预估费用',
      render: (value: unknown) => <span className="text-orange-600">¥{Number(value).toFixed(2)}</span>,
    },
    {
      key: 'actual_cost',
      title: '实际费用',
      render: (value: unknown) => {
        const v = Number(value)
        return v > 0 ? <span className="text-red-600">¥{v.toFixed(2)}</span> : '-'
      },
    },
    {
      key: 'status',
      title: '状态',
      render: (value: unknown) => {
        const status = statusMap[value as string]
        return (
          <span className={`px-2 py-1 rounded-full text-xs ${status?.color}`}>
            {status?.label || String(value)}
          </span>
        )
      },
    },
    {
      key: 'actions',
      title: '操作',
      render: (_value: unknown, record: MaintenanceReminder) => (
        <button
          onClick={() => openReminderModal(record)}
          className="text-primary-600 hover:text-primary-700 text-sm"
        >
          处理
        </button>
      ),
    },
  ]

  if (loading && !stats) {
    return <PageSkeleton />
  }

  const monthlyCostData = stats?.monthly_costs?.length ? stats.monthly_costs : []
  const urgencyData = stats?.urgency_distribution?.length ? stats.urgency_distribution : []

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">维保计划</h1>
        <div className="flex gap-3">
          <button
            onClick={handleCheckMileage}
            className="px-4 py-2 bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors shadow-sm"
          >
            🔍 检查里程
          </button>
          <button
            onClick={() => setPlanModalOpen(true)}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors shadow-sm"
          >
            + 新建计划
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="维保计划"
          value={stats?.total_plans || 0}
          icon="📋"
          color="blue"
          loading={loading}
        />
        <StatCard
          title="待处理提醒"
          value={stats?.pending_reminders || 0}
          icon="⏳"
          color="yellow"
          loading={loading}
        />
        <StatCard
          title="紧急提醒"
          value={stats?.high_reminders || 0}
          icon="⚠️"
          color="red"
          loading={loading}
        />
        <StatCard
          title="已过期"
          value={stats?.overdue_reminders || 0}
          icon="❌"
          color="red"
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">月度维保费用</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={monthlyCostData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">紧急程度分布</h3>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={urgencyData}
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={85}
                dataKey="value"
                label={({ name, percent }) =>
                  `${urgencyMap[name]?.label || name} ${(percent * 100).toFixed(0)}%`
                }
              >
                {urgencyData.map((_, index) => (
                  <Cell key={index} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm">
        <div className="border-b">
          <div className="flex">
            <button
              onClick={() => setActiveTab('plans')}
              className={`px-6 py-3 font-medium transition-colors ${
                activeTab === 'plans'
                  ? 'text-primary-600 border-b-2 border-primary-600'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              维保计划 ({plans.length})
            </button>
            <button
              onClick={() => setActiveTab('reminders')}
              className={`px-6 py-3 font-medium transition-colors ${
                activeTab === 'reminders'
                  ? 'text-primary-600 border-b-2 border-primary-600'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              维保提醒 ({reminders.length})
            </button>
          </div>
        </div>
        <div className="p-4">
          {activeTab === 'plans' ? (
            <DataTable columns={planColumns} data={plans} loading={loading} />
          ) : (
            <DataTable columns={reminderColumns} data={reminders} loading={loading} />
          )}
        </div>
      </div>

      <Modal
        isOpen={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title="新建维保计划"
        size="lg"
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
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
                    {v.plate_number} ({v.mileage.toLocaleString()} km)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">维保类型</label>
              <select
                value={planForm.maintenance_type}
                onChange={(e) => setPlanForm({ ...planForm, maintenance_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              >
                {Object.entries(maintenanceTypeMap).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">计划名称</label>
              <input
                type="text"
                value={planForm.plan_name}
                onChange={(e) => setPlanForm({ ...planForm, plan_name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="例如：常规保养-每5000公里"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">间隔里程 (km)</label>
              <input
                type="number"
                value={planForm.interval_mileage}
                onChange={(e) => setPlanForm({ ...planForm, interval_mileage: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="5000"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">预估费用 (¥)</label>
              <input
                type="number"
                step="0.01"
                value={planForm.estimated_cost}
                onChange={(e) => setPlanForm({ ...planForm, estimated_cost: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="500"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">描述</label>
              <textarea
                value={planForm.description}
                onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                rows={2}
                placeholder="维保项目描述"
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
              创建
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={reminderModalOpen}
        onClose={() => {
          setReminderModalOpen(false)
          setSelectedReminder(null)
        }}
        title="处理维保提醒"
        size="lg"
      >
        {selectedReminder && (
          <form onSubmit={handleUpdateReminder} className="space-y-4">
            <div className="bg-gray-50 rounded-lg p-4 space-y-2">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-gray-500">车牌号：</span>
                  <span className="font-medium">{selectedReminder.plate_number}</span>
                </div>
                <div>
                  <span className="text-gray-500">提醒编号：</span>
                  <span className="font-medium">{selectedReminder.reminder_no}</span>
                </div>
                <div>
                  <span className="text-gray-500">维保项目：</span>
                  <span className="font-medium">{selectedReminder.plan_name}</span>
                </div>
                <div>
                  <span className="text-gray-500">剩余里程：</span>
                  <span className="font-medium">{selectedReminder.remaining_mileage.toLocaleString()} km</span>
                </div>
                <div>
                  <span className="text-gray-500">预估费用：</span>
                  <span className="font-medium text-orange-600">¥{selectedReminder.estimated_cost.toFixed(2)}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">状态</label>
                <select
                  value={reminderForm.status}
                  onChange={(e) => setReminderForm({ ...reminderForm, status: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                >
                  <option value="pending">待处理</option>
                  <option value="in_progress">进行中</option>
                  <option value="completed">已完成</option>
                  <option value="dismissed">忽略</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">实际费用 (¥)</label>
                <input
                  type="number"
                  step="0.01"
                  value={reminderForm.actual_cost}
                  onChange={(e) => setReminderForm({ ...reminderForm, actual_cost: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                  placeholder="0.00"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">备注</label>
                <textarea
                  value={reminderForm.remark}
                  onChange={(e) => setReminderForm({ ...reminderForm, remark: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                  rows={2}
                  placeholder="维保备注"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={() => {
                  setReminderModalOpen(false)
                  setSelectedReminder(null)
                }}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
              >
                保存
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
