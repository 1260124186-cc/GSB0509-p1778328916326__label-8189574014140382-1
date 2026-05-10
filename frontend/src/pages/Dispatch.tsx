import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import apiClient from '../api/client'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

interface DispatchRecord {
  id: number
  dispatch_no: string
  plate_number: string
  driver_name: string
  use_date: string
  use_time_start: string
  destination: string
  purpose: string
}

interface Vehicle {
  id: number
  plate_number: string
}

interface Driver {
  id: number
  name: string
}

interface MaintenanceReminder {
  id: number
  reminder_no: string
  plate_number: string
  plan_name: string
  urgency: string
  remaining_mileage: number
  status: string
}

const urgencyMap: Record<string, { label: string; bgColor: string; textColor: string }> = {
  overdue: { label: '已过期', bgColor: 'bg-red-50', textColor: 'text-red-700 border-red-200' },
  high: { label: '紧急', bgColor: 'bg-orange-50', textColor: 'text-orange-700 border-orange-200' },
  medium: { label: '中等', bgColor: 'bg-yellow-50', textColor: 'text-yellow-700 border-yellow-200' },
  low: { label: '正常', bgColor: 'bg-green-50', textColor: 'text-green-700 border-green-200' },
}

export default function Dispatch() {
  const navigate = useNavigate()
  const [records, setRecords] = useState<DispatchRecord[]>([])
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [drivers, setDrivers] = useState<Driver[]>([])
  const [reminders, setReminders] = useState<MaintenanceReminder[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState({
    vehicle_id: '',
    driver_id: '',
    use_date: '',
    use_time_start: '',
    destination: '',
    purpose: '',
  })

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const [dispatchRes, vehicleRes, driverRes, reminderRes] = await Promise.all([
        apiClient.get('/dispatch'),
        apiClient.get('/vehicles'),
        apiClient.get('/drivers'),
        apiClient.get('/maintenance-reminders?status=pending'),
      ])
      if (dispatchRes.data.code === 200) setRecords(dispatchRes.data.data || [])
      if (vehicleRes.data.code === 200) setVehicles(vehicleRes.data.data || [])
      if (driverRes.data.code === 200) setDrivers(driverRes.data.data || [])
      if (reminderRes.data.code === 200) {
        const allReminders = reminderRes.data.data || []
        const urgentReminders = allReminders.filter(
          (r: MaintenanceReminder) => r.urgency === 'overdue' || r.urgency === 'high' || r.urgency === 'medium'
        )
        setReminders(urgentReminders.slice(0, 5))
      }
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await apiClient.post('/dispatch', form)
      if (res.data.code === 200) {
        toast.success('创建成功')
        setModalOpen(false)
        setForm({ vehicle_id: '', driver_id: '', use_date: '', use_time_start: '', destination: '', purpose: '' })
        fetchData()
      }
    } catch {
      // handled by interceptor
    }
  }

  const columns = [
    { key: 'dispatch_no', title: '调度单号' },
    { key: 'plate_number', title: '车牌号' },
    { key: 'driver_name', title: '司机' },
    { key: 'use_date', title: '用车日期' },
    { key: 'use_time_start', title: '开始时间' },
    { key: 'destination', title: '目的地' },
    { key: 'purpose', title: '用途' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">调度管理</h1>
        <button
          onClick={() => setModalOpen(true)}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors shadow-sm"
        >
          + 新建调度
        </button>
      </div>

      {reminders.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="text-xl">⚠️</span>
              <h3 className="text-lg font-semibold text-gray-800">维保提醒</h3>
              <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs font-medium">
                {reminders.length} 条待处理
              </span>
            </div>
            <button
              onClick={() => navigate('/maintenance')}
              className="text-sm text-primary-600 hover:text-primary-700 font-medium"
            >
              查看全部 →
            </button>
          </div>
          <div className="space-y-2">
            {reminders.map((reminder) => {
              const urgency = urgencyMap[reminder.urgency]
              return (
                <div
                  key={reminder.id}
                  className={`flex items-center justify-between p-3 rounded-lg border ${urgency?.bgColor || 'bg-gray-50'} ${urgency?.textColor || 'border-gray-200'}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${urgency?.bgColor || 'bg-gray-100'} ${urgency?.textColor || 'text-gray-700'}`}>
                      {urgency?.label || reminder.urgency}
                    </span>
                    <div>
                      <p className="font-medium text-sm">
                        {reminder.plate_number} - {reminder.plan_name}
                      </p>
                      <p className="text-xs text-gray-500">
                        剩余里程: {reminder.remaining_mileage.toLocaleString()} km
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate('/maintenance')}
                    className="text-xs px-3 py-1 bg-white border rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    处理
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <DataTable columns={columns} data={records} loading={loading} />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="新建调度单">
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
                  <option key={v.id} value={v.id}>{v.plate_number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">选择司机</label>
              <select
                value={form.driver_id}
                onChange={(e) => setForm({ ...form, driver_id: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none"
                required
              >
                <option value="">请选择</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">用车日期</label>
              <input type="date" value={form.use_date} onChange={(e) => setForm({ ...form, use_date: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">开始时间</label>
              <input type="time" value={form.use_time_start} onChange={(e) => setForm({ ...form, use_time_start: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">目的地</label>
              <input type="text" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-primary-500 outline-none" required />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">用途</label>
              <textarea value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })}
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
