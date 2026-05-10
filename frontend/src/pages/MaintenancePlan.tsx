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

interface MaintenancePlan {
  id: number
  plan_no: string
  vehicle_id: number
  plate_number: string
  plan_name: string
  maintenance_type: string
  mileage_interval: number
  last_mileage: number
  next_mileage: number
  current_mileage: number
  status: string
  remark: string
}

interface MaintenanceReminder {
  id: number
  reminder_no: string
  plan_id: number
  vehicle_id: number
  plate_number: string
  plan_name: string
  maintenance_type: string
  trigger_mileage: number
  current_mileage: number
  status: string
  remark: string
  created_at: string
}

interface Vehicle {
  id: number
  plate_number: string
  mileage: number
}

interface MaintenanceStats {
  total_plans: number
  active_plans: number
  pending_reminders: number
  completed_reminders: number
  plans_by_type: { maintenance_type: string; count: number }[]
  monthly_reminders: { name: string; value: number }[]
}

const maintenanceTypeMap: Record<string, string> = {
  oil_change: '机油更换',
  tire_rotation: '轮胎轮换',
  brake_check: '刹车检查',
  filter_replace: '滤芯更换',
  coolant_check: '冷却液检查',
  comprehensive: '综合保养',
  other: '其他',
}

const planStatusMap: Record<string, string> = {
  active: '生效中',
  paused: '已暂停',
  completed: '已完成',
}

const reminderStatusMap: Record<string, string> = {
  pending: '待处理',
  notified: '已通知',
  completed: '已完成',
  ignored: '已忽略',
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899']

export default function MaintenancePlan() {
  const [plans, setPlans] = useState<MaintenancePlan[]>([])
  const [reminders, setReminders] = useState<MaintenanceReminder[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [stats, setStats] = useState<MaintenanceStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'plans' | 'reminders'>('plans')
  const [form, setForm] = useState({
    vehicle_id: '',
    plan_name: '',
    maintenance_type: 'oil_change',
    mileage_interval: '',
    last_mileage: '',
    remark: '',
  })

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const [plansRes, remindersRes, vehiclesRes, statsRes] = await Promise.all([
        apiClient.get('/maintenance-plans'),
        apiClient.get('/maintenance-reminders'),
        apiClient.get('/vehicles'),
        apiClient.get('/maintenance-statistics'),
      ])
      if (plansRes.data.code === 200) setPlans(plansRes.data.data || [])
      if (remindersRes.data.code === 200) setReminders(remindersRes.data.data || [])
      if (vehiclesRes.data.code === 200) setVehicles(vehiclesRes.data.data || [])
      if (statsRes.data.code === 200) setStats(statsRes.data.data)
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await apiClient.post('/maintenance-plans', {
        ...form,
        mileage_interval: parseInt(form.mileage_interval),
        last_mileage: form.last_mileage ? parseFloat(form.last_mileage) : undefined,
      })
      if (res.data.code === 200) {
        toast.success('维保计划创建成功')
        setModalOpen(false)
        setForm({ vehicle_id: '', plan_name: '', maintenance_type: 'oil_change', mileage_interval: '', last_mileage: '', remark: '' })
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const handleReminderStatus = async (id: number, status: string) => {
    try {
      const res = await apiClient.put('/maintenance-reminders', { id, status })
      if (res.data.code === 200) {
        toast.success('状态更新成功')
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const planColumns = [
    { key: 'plan_no', title: '计划编号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'plan_name', title: '计划名称' },
    {
      key: 'maintenance_type',
      title: '维保类型',
      render: (value: unknown) => <>{maintenanceTypeMap[value as string] || value}</>,
    },
    {
      key: 'mileage_interval',
      title: '里程间隔(km)',
      render: (value: unknown) => <>{Number(value).toLocaleString()} km</>,
    },
    {
      key: 'next_mileage',
      title: '下次维保里程',
      render: (value: unknown) => (
        <span className="text-orange-600 font-medium">{Number(value).toLocaleString()} km</span>
      ),
    },
    {
      key: 'current_mileage',
      title: '当前里程',
      render: (value: unknown, record: MaintenancePlan) => {
        const current = Number(value)
        const next = Number(record.next_mileage)
        const diff = next - current
        const isNear = diff <= 0
        return (
          <span className={isNear ? 'text-red-600 font-medium' : ''}>
            {current.toLocaleString()} km
            {isNear && <span className="ml-1 text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded">需维保</span>}
          </span>
        )
      },
    },
    {
      key: 'status',
      title: '状态',
      render: (value: unknown) => {
        const status = value as string
        const colorMap: Record<string, string> = {
          active: 'bg-green-100 text-green-700',
          paused: 'bg-yellow-100 text-yellow-700',
          completed: 'bg-gray-100 text-gray-600',
        }
        return (
          <span className={`px-2 py-1 rounded-full text-xs font-medium ${colorMap[status] || ''}`}>
            {planStatusMap[status] || status}
          </span>
        )
      },
    },
  ]

  const reminderColumns = [
    { key: 'reminder_no', title: '提醒编号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'plan_name', title: '计划名称' },
    {
      key: 'maintenance_type',
      title: '维保类型',
      render: (value: unknown) => <>{maintenanceTypeMap[value as string] || value}</>,
    },
    {
      key: 'trigger_mileage',
      title: '触发里程',
      render: (value: unknown) => <>{Number(value).toLocaleString()} km</>,
    },
    {
      key: 'current_mileage',
      title: '当前里程',
      render: (value: unknown) => <>{Number(value).toLocaleString()} km</>,
    },
    {
      key: 'status',
      title: '状态',
      render: (value: unknown, record: MaintenanceReminder) => {
        const status = value as string
        const colorMap: Record<string, string> = {
          pending: 'bg-red-100 text-red-700',
          notified: 'bg-yellow-100 text-yellow-700',
          completed: 'bg-green-100 text-green-700',
          ignored: 'bg-gray-100 text-gray-600',
        }
        return (
          <span className="flex items-center gap-2">
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${colorMap[status] || ''}`}>
              {reminderStatusMap[status] || status}
            </span>
            {status === 'pending' && (
              <>
                <button
                  onClick={() => handleReminderStatus(record.id, 'completed')}
                  className="text-xs text-green-600 hover:text-green-800 underline"
                >
                  完成
                </button>
                <button
                  onClick={() => handleReminderStatus(record.id, 'ignored')}
                  className="text-xs text-gray-500 hover:text-gray-700 underline"
                >
                  忽略
                </button>
              </>
            )}
          </span>
        )
      },
    },
  ]

  const typeChartData = (stats?.plans_by_type || []).map((item) => ({
    name: maintenanceTypeMap[item.maintenance_type] || item.maintenance_type,
    value: item.count,
  }))

  const selectedVehicle = vehicles.find((v) => String(v.id) === form.vehicle_id)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">维保计划</h1>
        <button
          onClick={() => setModalOpen(true)}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors shadow-sm"
        >
          + 新建计划
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="维保计划总数" value={stats?.total_plans || 0} icon="📋" color="blue" />
        <StatCard title="生效中计划" value={stats?.active_plans || 0} icon="✅" color="green" />
        <StatCard title="待处理提醒" value={stats?.pending_reminders || 0} icon="🔔" color="yellow" />
        <StatCard title="已完成提醒" value={stats?.completed_reminders || 0} icon="🏁" color="purple" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">月度维保提醒统计</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={stats?.monthly_reminders || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} name="提醒数" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">维保类型分布</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={typeChartData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                dataKey="value"
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              >
                {typeChartData.map((_, index) => (
                  <Cell key={index} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex gap-4 border-b">
        <button
          onClick={() => setActiveTab('plans')}
          className={`pb-2 px-4 font-medium transition-colors ${
            activeTab === 'plans'
              ? 'text-primary-600 border-b-2 border-primary-600'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          维保计划
        </button>
        <button
          onClick={() => setActiveTab('reminders')}
          className={`pb-2 px-4 font-medium transition-colors ${
            activeTab === 'reminders'
              ? 'text-primary-600 border-b-2 border-primary-600'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          维保提醒
        </button>
      </div>

      {activeTab === 'plans' ? (
        <DataTable columns={planColumns} data={plans} loading={loading} />
      ) : (
        <DataTable columns={reminderColumns} data={reminders} loading={loading} />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="新建维保计划" size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">选择车辆</label>
              <select
                value={form.vehicle_id}
                onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                required
              >
                <option value="">请选择</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.plate_number} (当前: {Number(v.mileage).toLocaleString()} km)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">维保类型</label>
              <select
                value={form.maintenance_type}
                onChange={(e) => setForm({ ...form, maintenance_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
              >
                {Object.entries(maintenanceTypeMap).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">计划名称</label>
              <input
                type="text"
                value={form.plan_name}
                onChange={(e) => setForm({ ...form, plan_name: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">里程间隔(km)</label>
              <input
                type="number"
                value={form.mileage_interval}
                onChange={(e) => setForm({ ...form, mileage_interval: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder="如: 10000"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">上次维保里程(km)</label>
              <input
                type="number"
                value={form.last_mileage}
                onChange={(e) => setForm({ ...form, last_mileage: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                placeholder={selectedVehicle ? `默认当前里程 ${Number(selectedVehicle.mileage).toLocaleString()} km` : '留空则取当前里程'}
              />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">备注</label>
              <textarea
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                rows={2}
              />
            </div>
          </div>
          {form.mileage_interval && (
            <div className="bg-blue-50 p-3 rounded-lg text-sm text-blue-700">
              下次维保里程：
              {selectedVehicle
                ? (Number(form.last_mileage || selectedVehicle.mileage) + Number(form.mileage_interval)).toLocaleString()
                : '请先选择车辆'} km
            </div>
          )}
          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">取消</button>
            <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700">确定</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
