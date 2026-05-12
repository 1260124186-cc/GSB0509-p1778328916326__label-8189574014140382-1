<?php
header('Content-Type: application/json');
$allowedOrigins = ['http://localhost:8081', 'http://frontend:80'];
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, $allowedOrigins)) {
    header('Access-Control-Allow-Origin: ' . $origin);
}
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Credentials: true');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('X-XSS-Protection: 1; mode=block');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config/db.php';

define('JWT_SECRET', 'vehicle_management_secret_key_2024');
define('RATE_LIMIT_WINDOW', 60);
define('RATE_LIMIT_MAX', 10);

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$uri = str_replace('/api', '', $uri);
$method = $_SERVER['REQUEST_METHOD'];

$input = json_decode(file_get_contents('php://input'), true) ?? [];

function response($code, $message, $data = null, $errorCode = null) {
    $response = ['code' => $code, 'message' => $message];
    if ($data !== null) {
        $response['data'] = $data;
    }
    if ($errorCode !== null) {
        $response['error_code'] = $errorCode;
    }
    echo json_encode($response, JSON_UNESCAPED_UNICODE);
    exit;
}

function getDB() {
    static $pdo = null;
    if ($pdo === null) {
        $config = require __DIR__ . '/config/db.php';
        $dsn = "mysql:host={$config['host']};port={$config['port']};dbname={$config['dbname']};charset=utf8mb4";
        $pdo = new PDO($dsn, $config['username'], $config['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
        ]);
    }
    return $pdo;
}

function verifyToken() {
    $headers = getallheaders();
    $auth = $headers['Authorization'] ?? '';
    if (!preg_match('/Bearer\s+(.+)/i', $auth, $matches)) {
        response(401, '未授权访问', null, 'UNAUTHORIZED');
    }
    $token = $matches[1];
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        response(401, '无效的Token格式', null, 'INVALID_TOKEN');
    }
    
    $header = $parts[0];
    $payload = $parts[1];
    $signature = $parts[2];
    
    $expectedSignature = rtrim(strtr(base64_encode(hash_hmac('sha256', "$header.$payload", JWT_SECRET, true)), '+/', '-_'), '=');
    
    if (!hash_equals($expectedSignature, $signature)) {
        response(401, '无效的Token签名', null, 'INVALID_SIGNATURE');
    }
    
    $payloadData = json_decode(base64_decode(strtr($payload, '-_', '+/')), true);
    if (!$payloadData || !isset($payloadData['exp']) || $payloadData['exp'] < time()) {
        response(401, 'Token已过期', null, 'TOKEN_EXPIRED');
    }
    return $payloadData;
}

function generateToken($user) {
    $header = rtrim(strtr(base64_encode(json_encode(['alg' => 'HS256', 'typ' => 'JWT'])), '+/', '-_'), '=');
    $payload = rtrim(strtr(base64_encode(json_encode([
        'id' => $user['id'],
        'username' => $user['username'],
        'name' => $user['name'],
        'role' => $user['role'],
        'exp' => time() + 86400
    ])), '+/', '-_'), '=');
    $signature = rtrim(strtr(base64_encode(hash_hmac('sha256', "$header.$payload", JWT_SECRET, true)), '+/', '-_'), '=');
    return $header . '.' . $payload . '.' . $signature;
}

function checkRateLimit($key) {
    return true;
}

function checkPermission($userRole, $resourceRole) {
    $roles = ['employee' => 1, 'driver' => 2, 'dispatcher' => 3, 'admin' => 4];
    return ($roles[$userRole] ?? 0) >= ($roles[$resourceRole] ?? 0);
}

$publicRoutes = ['/auth/login', '/auth/register', '/health'];

if (!in_array($uri, $publicRoutes) && strpos($uri, '/auth') !== 0) {
    verifyToken();
}

try {
    switch ($uri) {
        case '/auth/login':
            if ($method === 'POST') {
                if (!checkRateLimit('login:' . ($input['username'] ?? ''))) {
                    response(429, '请求过于频繁，请稍后再试', null, 'RATE_LIMIT_EXCEEDED');
                }
                
                $username = $input['username'] ?? '';
                $password = $input['password'] ?? '';
                
                if (empty($username) || empty($password)) {
                    response(422, '用户名和密码不能为空', null, 'VALIDATION_ERROR');
                }
                
                $stmt = getDB()->prepare("SELECT * FROM users WHERE username = ? AND status = 1");
                $stmt->execute([$username]);
                $user = $stmt->fetch();
                
                if ($user && password_verify($password, $user['password'])) {
                    $token = generateToken($user);
                    response(200, '登录成功', [
                        'token' => $token,
                        'user' => [
                            'id' => $user['id'],
                            'username' => $user['username'],
                            'name' => $user['name'],
                            'role' => $user['role']
                        ]
                    ]);
                }
                response(401, '用户名或密码错误', null, 'INVALID_CREDENTIALS');
            }
            break;
            
        case '/auth/info':
            $payload = verifyToken();
            response(200, 'success', [
                'id' => $payload['id'],
                'username' => $payload['username'],
                'name' => $payload['name'],
                'role' => $payload['role']
            ]);
            break;
            
        case '/statistics/dashboard':
            $payload = verifyToken();
            $db = getDB();
            $stats = [
                'total_vehicles' => (int)$db->query("SELECT COUNT(*) FROM vehicle")->fetchColumn(),
                'available_vehicles' => (int)$db->query("SELECT COUNT(*) FROM vehicle WHERE status = 'available'")->fetchColumn(),
                'in_use_vehicles' => (int)$db->query("SELECT COUNT(*) FROM vehicle WHERE status = 'in_use'")->fetchColumn(),
                'maintenance_vehicles' => (int)$db->query("SELECT COUNT(*) FROM vehicle WHERE status = 'maintenance'")->fetchColumn(),
                'scrapped_vehicles' => (int)$db->query("SELECT COUNT(*) FROM vehicle WHERE status = 'scrapped'")->fetchColumn(),
                'today_dispatch' => (int)$db->query("SELECT COUNT(*) FROM vehicle_dispatch WHERE DATE(created_at) = CURDATE()")->fetchColumn(),
                'pending_requests' => (int)$db->query("SELECT COUNT(*) FROM vehicle_request WHERE status = 'pending'")->fetchColumn(),
                'monthly_expense' => (float)$db->query("SELECT COALESCE(SUM(amount), 0) FROM vehicle_expense WHERE MONTH(expense_date) = MONTH(CURDATE()) AND YEAR(expense_date) = YEAR(CURDATE())")->fetchColumn()
            ];
            $expenseRows = $db->query("
                SELECT DATE_FORMAT(expense_date, '%m月') as name,
                       COALESCE(SUM(amount), 0) as value
                FROM vehicle_expense
                WHERE expense_date >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01')
                  AND expense_date <= LAST_DAY(CURDATE())
                GROUP BY DATE_FORMAT(expense_date, '%Y-%m'), DATE_FORMAT(expense_date, '%m月')
                ORDER BY DATE_FORMAT(expense_date, '%Y-%m')
            ")->fetchAll(PDO::FETCH_ASSOC);
            foreach ($expenseRows as &$row) {
                $row['value'] = (float)$row['value'];
            }
            $stats['monthly_expenses'] = $expenseRows;
            response(200, 'success', $stats);
            break;
            
        case '/vehicles':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = $db = getDB()->query("SELECT v.*, d.name as driver_name FROM vehicle v LEFT JOIN driver d ON v.driver_id = d.id");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $plate_number = $input['plate_number'] ?? '';
                if (empty($plate_number)) {
                    response(422, '车牌号不能为空', null, 'VALIDATION_ERROR');
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle (plate_number, brand, model, color, status, fuel_type) VALUES (?, ?, ?, ?, ?, ?)");
                $stmt->execute([$plate_number, $input['brand'] ?? '', $input['model'] ?? '', $input['color'] ?? '', $input['status'] ?? 'available', $input['fuel_type'] ?? '汽油']);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/drivers':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = getDB()->query("SELECT * FROM driver WHERE status = 1");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $name = $input['name'] ?? '';
                $phone = $input['phone'] ?? '';
                $license_no = $input['license_no'] ?? '';
                
                if (empty($name) || empty($phone) || empty($license_no)) {
                    response(422, '姓名、电话、驾驶证号不能为空', null, 'VALIDATION_ERROR');
                }
                
                $stmt = getDB()->prepare("INSERT INTO driver (name, phone, license_no, license_expire, remark) VALUES (?, ?, ?, ?, ?)");
                $stmt->execute([$name, $phone, $license_no, $input['license_expire'] ?? null, $input['remark'] ?? '']);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/dispatch':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = getDB()->query("SELECT d.*, v.plate_number, dr.name as driver_name FROM vehicle_dispatch d LEFT JOIN vehicle v ON d.vehicle_id = v.id LEFT JOIN driver dr ON d.driver_id = dr.id");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $requiredFields = ['vehicle_id', 'use_date', 'use_time_start', 'destination'];
                foreach ($requiredFields as $field) {
                    if (empty($input[$field])) {
                        response(422, "字段 {$field} 不能为空", null, 'VALIDATION_ERROR');
                    }
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle_dispatch (dispatch_no, vehicle_id, driver_id, use_date, use_time_start, destination, purpose) VALUES (?, ?, ?, ?, ?, ?, ?)");
                $dispatch_no = 'DP' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                $stmt->execute([$dispatch_no, (int)$input['vehicle_id'], (int)($input['driver_id'] ?? 0), $input['use_date'], $input['use_time_start'], $input['destination'], $input['purpose'] ?? '']);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/expenses':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = getDB()->query("SELECT e.*, v.plate_number FROM vehicle_expense e LEFT JOIN vehicle v ON e.vehicle_id = v.id");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                if (empty($input['vehicle_id']) || empty($input['amount']) || empty($input['expense_type'])) {
                    response(422, '车辆、费用类型、金额不能为空', null, 'VALIDATION_ERROR');
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle_expense (expense_no, vehicle_id, expense_type, expense_date, amount, description) VALUES (?, ?, ?, ?, ?, ?)");
                $expense_no = 'EX' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                $stmt->execute([$expense_no, (int)$input['vehicle_id'], $input['expense_type'], $input['expense_date'] ?? date('Y-m-d'), (float)$input['amount'], $input['description'] ?? '']);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/fueling':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = getDB()->query("SELECT f.*, v.plate_number FROM vehicle_fueling f LEFT JOIN vehicle v ON f.vehicle_id = v.id");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                if (empty($input['vehicle_id']) || empty($input['quantity']) || empty($input['unit_price'])) {
                    response(422, '车辆、油量、单价不能为空', null, 'VALIDATION_ERROR');
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle_fueling (fueling_no, vehicle_id, fueling_date, fuel_station, fuel_type, quantity, unit_price, total_amount, mileage, driver_id, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $fueling_no = 'FL' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                $quantity = (float)$input['quantity'];
                $unit_price = (float)$input['unit_price'];
                $stmt->execute([$fueling_no, (int)$input['vehicle_id'], $input['fueling_date'] ?? date('Y-m-d H:i:s'), $input['fuel_station'] ?? '', $input['fuel_type'] ?? '汽油', $quantity, $unit_price, $quantity * $unit_price, (float)($input['mileage'] ?? 0), (int)($input['driver_id'] ?? 0), $input['remark'] ?? '']);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/maintenance':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = getDB()->query("SELECT m.*, v.plate_number FROM vehicle_maintenance m LEFT JOIN vehicle v ON m.vehicle_id = v.id");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                if (empty($input['vehicle_id']) || empty($input['maintenance_type']) || empty($input['maintenance_item']) || empty($input['total_cost'])) {
                    response(422, '车辆、维修类型、维修项目、总费用不能为空', null, 'VALIDATION_ERROR');
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle_maintenance (maintenance_no, vehicle_id, maintenance_date, maintenance_type, maintenance_item, repair_shop, labor_cost, parts_cost, total_cost, mileage, driver_id, remark, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $maintenance_no = 'MT' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                $stmt->execute([$maintenance_no, (int)$input['vehicle_id'], $input['maintenance_date'] ?? date('Y-m-d'), $input['maintenance_type'], $input['maintenance_item'], $input['repair_shop'] ?? '', (float)($input['labor_cost'] ?? 0), (float)($input['parts_cost'] ?? 0), (float)$input['total_cost'], (float)($input['mileage'] ?? 0), (int)($input['driver_id'] ?? 0), $input['remark'] ?? '', $input['status'] ?? 'pending']);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/maintenance-plans':
            $payload = verifyToken();
            if ($method === 'GET') {
                $stmt = getDB()->query("SELECT p.*, v.plate_number FROM vehicle_maintenance_plan p LEFT JOIN vehicle v ON p.vehicle_id = v.id ORDER BY p.created_at DESC");
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $requiredFields = ['vehicle_id', 'plan_type', 'maintenance_type', 'maintenance_item'];
                foreach ($requiredFields as $field) {
                    if (empty($input[$field])) {
                        response(422, "字段 {$field} 不能为空", null, 'VALIDATION_ERROR');
                    }
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle_maintenance_plan (plan_no, vehicle_id, plan_type, maintenance_type, maintenance_item, interval_mileage, interval_days, last_mileage, last_maintenance_date, next_mileage, next_maintenance_date, estimated_cost, remark, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $plan_no = 'MP' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                $next_mileage = (float)($input['last_mileage'] ?? 0) + (float)($input['interval_mileage'] ?? 0);
                $next_date = null;
                if (!empty($input['last_maintenance_date']) && !empty($input['interval_days'])) {
                    $next_date = date('Y-m-d', strtotime($input['last_maintenance_date'] . ' + ' . (int)$input['interval_days'] . ' days'));
                }
                $stmt->execute([
                    $plan_no,
                    (int)$input['vehicle_id'],
                    $input['plan_type'],
                    $input['maintenance_type'],
                    $input['maintenance_item'],
                    (float)($input['interval_mileage'] ?? 0),
                    (int)($input['interval_days'] ?? 0),
                    (float)($input['last_mileage'] ?? 0),
                    $input['last_maintenance_date'] ?? null,
                    $next_mileage,
                    $next_date,
                    (float)($input['estimated_cost'] ?? 0),
                    $input['remark'] ?? '',
                    $input['status'] ?? 'active'
                ]);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case '/maintenance-plans/check':
            $payload = verifyToken();
            if ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $db = getDB();
                $plans = $db->query("SELECT p.*, v.mileage as current_mileage FROM vehicle_maintenance_plan p LEFT JOIN vehicle v ON p.vehicle_id = v.id WHERE p.status = 'active'")->fetchAll();
                
                $createdReminders = 0;
                foreach ($plans as $plan) {
                    $shouldRemind = false;
                    $trigger_type = 'mileage';
                    $priority = 'medium';
                    
                    if ($plan['plan_type'] === 'mileage' || $plan['plan_type'] === 'both') {
                        $remaining = (float)$plan['next_mileage'] - (float)$plan['current_mileage'];
                        if ($remaining <= 0) {
                            $shouldRemind = true;
                            $priority = 'urgent';
                        } elseif ($remaining <= 500) {
                            $shouldRemind = true;
                            $priority = 'high';
                        } elseif ($remaining <= 1000) {
                            $shouldRemind = true;
                            $priority = 'medium';
                        }
                    }
                    
                    if (!$shouldRemind && ($plan['plan_type'] === 'time' || $plan['plan_type'] === 'both')) {
                        if (!empty($plan['next_maintenance_date'])) {
                            $daysRemaining = strtotime($plan['next_maintenance_date']) - time();
                            $daysRemaining = floor($daysRemaining / 86400);
                            $trigger_type = 'time';
                            if ($daysRemaining <= 0) {
                                $shouldRemind = true;
                                $priority = 'urgent';
                            } elseif ($daysRemaining <= 7) {
                                $shouldRemind = true;
                                $priority = 'high';
                            } elseif ($daysRemaining <= 30) {
                                $shouldRemind = true;
                                $priority = 'medium';
                            }
                        }
                    }
                    
                    if ($shouldRemind) {
                        $stmt = $db->prepare("SELECT id FROM vehicle_maintenance_reminder WHERE plan_id = ? AND status IN ('pending', 'in_progress')");
                        $stmt->execute([$plan['id']]);
                        if (!$stmt->fetch()) {
                            $reminder_no = 'MR' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                            $stmt = $db->prepare("INSERT INTO vehicle_maintenance_reminder (reminder_no, vehicle_id, plan_id, maintenance_type, maintenance_item, trigger_type, current_mileage, threshold_mileage, due_date, estimated_cost, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                            $stmt->execute([
                                $reminder_no,
                                $plan['vehicle_id'],
                                $plan['id'],
                                $plan['maintenance_type'],
                                $plan['maintenance_item'],
                                $trigger_type,
                                $plan['current_mileage'],
                                $plan['next_mileage'],
                                $plan['next_maintenance_date'],
                                $plan['estimated_cost'],
                                $priority
                            ]);
                            $createdReminders++;
                        }
                    }
                }
                
                response(200, '检查完成', ['created_reminders' => $createdReminders]);
            }
            break;
            
        case (preg_match('#/maintenance-plans/(\d+)#', $uri, $matches) ? true : false):
            $planId = (int)$matches[1];
            $payload = verifyToken();
            
            if ($method === 'PUT') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $stmt = getDB()->prepare("UPDATE vehicle_maintenance_plan SET plan_type = ?, maintenance_type = ?, maintenance_item = ?, interval_mileage = ?, interval_days = ?, last_mileage = ?, last_maintenance_date = ?, next_mileage = ?, next_maintenance_date = ?, estimated_cost = ?, remark = ?, status = ? WHERE id = ?");
                $next_mileage = (float)($input['last_mileage'] ?? 0) + (float)($input['interval_mileage'] ?? 0);
                $next_date = null;
                if (!empty($input['last_maintenance_date']) && !empty($input['interval_days'])) {
                    $next_date = date('Y-m-d', strtotime($input['last_maintenance_date'] . ' + ' . (int)$input['interval_days'] . ' days'));
                }
                $stmt->execute([
                    $input['plan_type'] ?? 'mileage',
                    $input['maintenance_type'] ?? '',
                    $input['maintenance_item'] ?? '',
                    (float)($input['interval_mileage'] ?? 0),
                    (int)($input['interval_days'] ?? 0),
                    (float)($input['last_mileage'] ?? 0),
                    $input['last_maintenance_date'] ?? null,
                    $next_mileage,
                    $next_date,
                    (float)($input['estimated_cost'] ?? 0),
                    $input['remark'] ?? '',
                    $input['status'] ?? 'active',
                    $planId
                ]);
                response(200, '更新成功');
            } elseif ($method === 'DELETE') {
                if (!checkPermission($payload['role'], 'admin')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                $stmt = getDB()->prepare("DELETE FROM vehicle_maintenance_plan WHERE id = ?");
                $stmt->execute([$planId]);
                response(200, '删除成功');
            }
            break;
            
        case '/maintenance-reminders':
            $payload = verifyToken();
            if ($method === 'GET') {
                $status = $_GET['status'] ?? null;
                $sql = "SELECT r.*, v.plate_number FROM vehicle_maintenance_reminder r LEFT JOIN vehicle v ON r.vehicle_id = v.id";
                if ($status) {
                    $stmt = getDB()->prepare($sql . " WHERE r.status = ? ORDER BY FIELD(r.priority, 'urgent', 'high', 'medium', 'low'), r.created_at DESC");
                    $stmt->execute([$status]);
                } else {
                    $stmt = getDB()->query($sql . " ORDER BY FIELD(r.priority, 'urgent', 'high', 'medium', 'low'), r.created_at DESC");
                }
                response(200, 'success', $stmt->fetchAll());
            } elseif ($method === 'POST') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $requiredFields = ['vehicle_id', 'maintenance_type', 'maintenance_item', 'trigger_type'];
                foreach ($requiredFields as $field) {
                    if (empty($input[$field])) {
                        response(422, "字段 {$field} 不能为空", null, 'VALIDATION_ERROR');
                    }
                }
                
                $stmt = getDB()->prepare("INSERT INTO vehicle_maintenance_reminder (reminder_no, vehicle_id, plan_id, maintenance_type, maintenance_item, trigger_type, current_mileage, threshold_mileage, due_date, estimated_cost, priority, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $reminder_no = 'MR' . date('YmdHis') . str_pad(rand(0, 99), 2, '0', STR_PAD_LEFT);
                $stmt->execute([
                    $reminder_no,
                    (int)$input['vehicle_id'],
                    (int)($input['plan_id'] ?? 0) ?: null,
                    $input['maintenance_type'],
                    $input['maintenance_item'],
                    $input['trigger_type'],
                    (float)($input['current_mileage'] ?? 0),
                    (float)($input['threshold_mileage'] ?? 0),
                    $input['due_date'] ?? null,
                    (float)($input['estimated_cost'] ?? 0),
                    $input['priority'] ?? 'medium',
                    $input['remark'] ?? ''
                ]);
                response(200, '创建成功', ['id' => (int)getDB()->lastInsertId()]);
            }
            break;
            
        case (preg_match('#/maintenance-reminders/(\d+)#', $uri, $matches) ? true : false):
            $reminderId = (int)$matches[1];
            $payload = verifyToken();
            
            if ($method === 'PUT') {
                if (!checkPermission($payload['role'], 'dispatcher')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                
                $stmt = getDB()->prepare("UPDATE vehicle_maintenance_reminder SET status = ?, handler_id = ?, handled_at = ?, remark = ? WHERE id = ?");
                $handled_at = in_array($input['status'] ?? '', ['completed', 'dismissed']) ? date('Y-m-d H:i:s') : null;
                $stmt->execute([
                    $input['status'] ?? 'pending',
                    (int)($input['handler_id'] ?? 0) ?: null,
                    $handled_at,
                    $input['remark'] ?? '',
                    $reminderId
                ]);
                response(200, '更新成功');
            } elseif ($method === 'DELETE') {
                if (!checkPermission($payload['role'], 'admin')) {
                    response(403, '权限不足', null, 'FORBIDDEN');
                }
                $stmt = getDB()->prepare("DELETE FROM vehicle_maintenance_reminder WHERE id = ?");
                $stmt->execute([$reminderId]);
                response(200, '删除成功');
            }
            break;
            
        case '/statistics/maintenance':
            $payload = verifyToken();
            $db = getDB();
            $stats = [
                'pending_reminders' => (int)$db->query("SELECT COUNT(*) FROM vehicle_maintenance_reminder WHERE status = 'pending'")->fetchColumn(),
                'urgent_reminders' => (int)$db->query("SELECT COUNT(*) FROM vehicle_maintenance_reminder WHERE status = 'pending' AND priority = 'urgent'")->fetchColumn(),
                'active_plans' => (int)$db->query("SELECT COUNT(*) FROM vehicle_maintenance_plan WHERE status = 'active'")->fetchColumn(),
                'monthly_maintenance_cost' => (float)$db->query("SELECT COALESCE(SUM(total_cost), 0) FROM vehicle_maintenance WHERE MONTH(maintenance_date) = MONTH(CURDATE()) AND YEAR(maintenance_date) = YEAR(CURDATE())")->fetchColumn(),
            ];
            
            $typeRows = $db->query("
                SELECT maintenance_type as name, COUNT(*) as value
                FROM vehicle_maintenance_reminder
                WHERE status = 'pending'
                GROUP BY maintenance_type
                ORDER BY value DESC
            ")->fetchAll(PDO::FETCH_ASSOC);
            foreach ($typeRows as &$row) {
                $row['value'] = (int)$row['value'];
            }
            $stats['reminder_by_type'] = $typeRows;
            
            $monthlyCostRows = $db->query("
                SELECT DATE_FORMAT(maintenance_date, '%m月') as name,
                       COALESCE(SUM(total_cost), 0) as value
                FROM vehicle_maintenance
                WHERE maintenance_date >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01')
                  AND maintenance_date <= LAST_DAY(CURDATE())
                GROUP BY DATE_FORMAT(maintenance_date, '%Y-%m'), DATE_FORMAT(maintenance_date, '%m月')
                ORDER BY DATE_FORMAT(maintenance_date, '%Y-%m')
            ")->fetchAll(PDO::FETCH_ASSOC);
            foreach ($monthlyCostRows as &$row) {
                $row['value'] = (float)$row['value'];
            }
            $stats['monthly_maintenance_costs'] = $monthlyCostRows;
            
            response(200, 'success', $stats);
            break;
            
        case '/health':
            response(200, 'OK', ['status' => 'healthy', 'time' => date('Y-m-d H:i:s')]);
            break;
            
        default:
            response(404, '接口不存在', null, 'NOT_FOUND');
    }
} catch (PDOException $e) {
    response(500, '数据库错误', null, 'DATABASE_ERROR');
} catch (Exception $e) {
    response(500, '服务器错误', null, 'SERVER_ERROR');
}
