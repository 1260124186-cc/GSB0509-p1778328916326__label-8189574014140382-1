import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts'
import apiClient from '../api/client'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import StatCard from '../components/StatCard'

interface ExpenseRecord {
  id: number
  expense_no: string
  plate_number: string
  expense_type: string
  expense_date: string
  amount: number
  description: string
}

interface Vehicle {
  id: number
  plate_number: string
}

interface MaintenanceStats {
  total_plans: number
  pending_reminders: number
  completed_reminders: number
  monthly_costs: { name: string; value: number }[]
}

const expenseTypeMap: Record<string, string> = {
  insurance: '保险费',
  annual_review: '年检费',
  fuel: '加油费',
  toll: '过路费',
  parking: '停车费',
  repair: '维修/保养费',
  maintenance: '维保费用',
  other: '其他',
}

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4']

export default function Expenses() {
  const [records, setRecords] = useState<ExpenseRecord[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [maintenanceStats, setMaintenanceStats] = useState<MaintenanceStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState({
    vehicle_id: '',
    expense_type: 'insurance',
    expense_date: '',
    amount: '',
    description: '',
  })

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const [expenseRes, vehicleRes, maintenanceRes] = await Promise.all([
        apiClient.get('/expenses'),
        apiClient.get('/vehicles'),
        apiClient.get('/maintenance/statistics'),
      ])
      if (expenseRes.data.code === 200) setRecords(expenseRes.data.data || [])
      if (vehicleRes.data.code === 200) setVehicles(vehicleRes.data.data || [])
      if (maintenanceRes.data.code === 200) setMaintenanceStats(maintenanceRes.data.data)
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await apiClient.post('/expenses', { ...form, amount: parseFloat(form.amount) })
      if (res.data.code === 200) {
        toast.success('添加成功')
        setModalOpen(false)
        setForm({ vehicle_id: '', expense_type: 'insurance', expense_date: '', amount: '', description: '' })
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const columns = [
    { key: 'expense_no', title: '费用单号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'expense_type', title: '费用类型', render: (value: unknown) => <>{expenseTypeMap[value as string] || value}</> },
    { key: 'expense_date', title: '日期' },
    {
      key: 'amount',
      title: '金额',
      render: (value: unknown) => <span className="text-red-600 font-medium">¥{Number(value).toFixed(2)}</span>,
    },
    { key: 'description', title: '描述' },
  ]

  const expenseTypeSummary = records.reduce((acc, record) => {
    const type = record.expense_type
    if (!acc[type]) {
      acc[type] = { name: expenseTypeMap[type] || type, value: 0 }
    }
    acc[type].value += Number(record.amount)
    return acc
  }, {} as Record<string, { name: string; value: number }>)

  const pieData = Object.values(expenseTypeSummary)

  const monthlyMaintenanceCost = maintenanceStats?.monthly_costs?.length ? maintenanceStats.monthly_costs : []
  const totalMaintenanceCost = monthlyMaintenanceCost.reduce((sum, item) => sum + item.value, 0)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">费用管理</h1>
        <button
          onClick={() => setModalOpen(true)}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors shadow-sm"
        >
          + 添加费用
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="总费用记录"
          value={records.length}
          icon="📄"
          color="blue"
          loading={loading}
        />
        <StatCard
          title="本月费用总额"
          value={`¥${records
            .filter((r) => r.expense_date.startsWith(new Date().toISOString().slice(0, 7)))
            .reduce((sum, r) => sum + Number(r.amount), 0)
            .toFixed(2)}`}
          icon="💰"
          color="red"
          loading={loading}
        />
        <StatCard
          title="维保计划"
          value={maintenanceStats?.total_plans || 0}
          icon="📋"
          color="green"
          loading={loading}
        />
        <StatCard
          title="维保累计花费"
          value={`¥${totalMaintenanceCost.toFixed(2)}`}
          icon="🔧"
          color="purple"
          loading={loading}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">月度维保费用</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={monthlyMaintenanceCost}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip formatter={(value: number) => [`¥${value.toFixed(2)}`, '维保费用']} />
              <Bar dataKey="value" fill="#8b5cf6" radius={[4, 4, 0, 0]} name="维保费用" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">费用类型分布</h3>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={85}
                dataKey="value"
                label={({ name, percent }) =>
                  `${name} ${(percent * 100).toFixed(0)}%`
                }
              >
                {pieData.map((_, index) => (
                  <Cell key={index} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(value: number) => [`¥${value.toFixed(2)}`, '金额']} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <DataTable columns={columns} data={records} loading={loading} />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="添加费用">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">选择车辆</label>
              <select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" required>
                <option value="">请选择</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate_number}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">费用类型</label>
              <select value={form.expense_type} onChange={(e) => setForm({ ...form, expense_type: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none">
                {Object.entries(expenseTypeMap).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">日期</label>
              <input type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">金额</label>
              <input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" required />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">描述</label>
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" rows={2} />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">取消</button>
            <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700">确定</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
