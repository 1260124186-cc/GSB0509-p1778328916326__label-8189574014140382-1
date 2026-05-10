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

const expenseTypeMap: Record<string, string> = {
  insurance: '保险费',
  annual_review: '年检费',
  fuel: '加油费',
  maintenance: '维保费',
  parking: '停车费',
  toll: '过路费',
  repair: '违章罚款',
  other: '其他',
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16']

export default function Expenses() {
  const [records, setRecords] = useState<ExpenseRecord[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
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
      const [expenseRes, vehicleRes] = await Promise.all([
        apiClient.get('/expenses'),
        apiClient.get('/vehicles'),
      ])
      if (expenseRes.data.code === 200) setRecords(expenseRes.data.data || [])
      if (vehicleRes.data.code === 200) setVehicles(vehicleRes.data.data || [])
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

  const maintenanceRecords = records.filter((r) => r.expense_type === 'maintenance' || r.expense_type === 'repair')
  const maintenanceTotal = maintenanceRecords.reduce((sum, r) => sum + Number(r.amount), 0)
  const totalExpenses = records.reduce((sum, r) => sum + Number(r.amount), 0)

  const typeExpenseData = Object.entries(
    records.reduce<Record<string, number>>((acc, r) => {
      const type = expenseTypeMap[r.expense_type] || r.expense_type
      acc[type] = (acc[type] || 0) + Number(r.amount)
      return acc
    }, {})
  ).map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))

  const vehicleExpenseData = Object.entries(
    maintenanceRecords.reduce<Record<string, number>>((acc, r) => {
      acc[r.plate_number] = (acc[r.plate_number] || 0) + Number(r.amount)
      return acc
    }, {})
  ).map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))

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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl shadow-sm p-6">
          <p className="text-gray-500 text-sm mb-1">总费用</p>
          <p className="text-2xl font-bold text-gray-800">¥{totalExpenses.toFixed(2)}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-6">
          <p className="text-gray-500 text-sm mb-1">维保费用</p>
          <p className="text-2xl font-bold text-orange-600">¥{maintenanceTotal.toFixed(2)}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-6">
          <p className="text-gray-500 text-sm mb-1">维保占比</p>
          <p className="text-2xl font-bold text-indigo-600">{totalExpenses > 0 ? ((maintenanceTotal / totalExpenses) * 100).toFixed(1) : 0}%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">费用类型分布</h3>
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={typeExpenseData}
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={90}
                dataKey="value"
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              >
                {typeExpenseData.map((_, index) => (
                  <Cell key={index} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(value: number) => `¥${value.toFixed(2)}`} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">各车辆维保费用</h3>
          {vehicleExpenseData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={vehicleExpenseData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip formatter={(value: number) => `¥${value.toFixed(2)}`} />
                <Bar dataKey="value" fill="#f59e0b" radius={[4, 4, 0, 0]} name="维保费用" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex items-center justify-center h-[280px] text-gray-400">暂无维保费用数据</div>
          )}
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

