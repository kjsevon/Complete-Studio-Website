<?php
declare(strict_types=1);

// One schedule for the entire property. Only owner-approved sessions and
// owner blocks remove availability. Never cache contact or scheduling data.
ini_set('display_errors', '0');
date_default_timezone_set('America/Los_Angeles');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, no-store, max-age=0');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');
const OWNER_HASH = '16e8d6014e08bf614292ed5da72e6d09fd7a1a94ccaa7896be6f0bace77f3e0c';
const SHOOTS = ['Photography','Video production','Music video','Content creation','Other'];
const EXPERIENCES = ['Brand activation','Pop-up shop','Private event','Listening party','Workshop','Other'];
const LENGTHS = [2,4,8,12];
const SHOOT_TIMES = [8,10,12,14,16,18];

function respond(array $result, int $code = 200): void {
    http_response_code($code);
    echo json_encode($result, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function reject(string $error, int $code = 400): void {
    respond(['ok'=>false, 'error'=>$error], $code);
}
function field(array $obj, string $name, int $limit, bool $required=true): string {
    $s=$obj[$name]??'';
    if (!is_string($s) || strlen($s)>$limit*4 || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $s)
        || preg_match_all('/./us',$s)>$limit || ($required && trim($s)==='')) {
        reject('Please check the '.$name.' field.');
    }
    return trim($s);
}
function address(string $email): string {
    if (strlen($email)>254 || !filter_var($email,FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/',$email)) {
        reject('Please enter a valid email address.');
    }
    return $email;
}
function dateRange(string $date,string $min,string $max): void {
    if (!preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D',$date,$m) ||
        !checkdate((int)$m[2],(int)$m[3],(int)$m[1]) || $date<$min || $date>$max) {
        reject('Choose a date in the booking window.');
    }
}
function query(PDO $db,string $sql,array $args=[]): PDOStatement {
    $s=$db->prepare($sql);
    $s->execute($args);
    return $s;
}
function store(): PDO {
    // Store all visitor data and mail settings OUTSIDE the web root and Git checkout.
    $root=realpath($_SERVER['DOCUMENT_ROOT']??'');
    if (!$root || $root==='/' || realpath(__DIR__)!==$root) throw new RuntimeException('root');
    $dir=dirname($root).'/.complete-reservations';
    umask(0077);
    if (!is_dir($dir) && !@mkdir($dir,0700) && !is_dir($dir)) throw new RuntimeException('storage');
    if (is_link($dir) || realpath($dir)!==$dir || is_link($dir.'/studio.sqlite')) throw new RuntimeException('path');
    $db=new PDO('sqlite:'.$dir.'/studio.sqlite',null,null,[
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT=>5
    ]);
    $db->exec('PRAGMA busy_timeout=5000');
    $db->exec('CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY, settings TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY, receipt TEXT UNIQUE, date TEXT NOT NULL, start INTEGER NOT NULL,
        hours INTEGER NOT NULL, kind TEXT NOT NULL, project TEXT NOT NULL, people INTEGER NOT NULL,
        name TEXT NOT NULL, email TEXT NOT NULL, notes TEXT NOT NULL, price INTEGER,
        status TEXT NOT NULL, created TEXT NOT NULL, notified INTEGER DEFAULT 0, alerted INTEGER DEFAULT 0);
        CREATE INDEX IF NOT EXISTS schedule ON bookings (date,status);
        CREATE TABLE IF NOT EXISTS limits (bucket TEXT PRIMARY KEY, count INTEGER, expires INTEGER);');
    return $db;
}
function config(PDO $db): array {
    $raw=$db->query('SELECT settings FROM config WHERE id=1')->fetchColumn();
    return $raw?json_decode($raw,true,16,JSON_THROW_ON_ERROR):[
        'recipient'=>'','rates'=>null,'enabled'=>false,'mailEnabled'=>false
    ];
}
// Always hold the SQLite write lock when checking and assigning space.
function checkOpen(PDO $db,string $date,int $start,int $hours): void {
    $conflict=query($db,"SELECT 1 FROM bookings WHERE status IN ('approved','blocked')
        AND date=? AND start < CAST(? AS INTEGER) AND start+hours > CAST(? AS INTEGER) LIMIT 1",
        [$date,$start+$hours,$start])->fetchColumn();
    if ($conflict) reject('This time is no longer available. Please choose another time.',409);
}
function limitRequests(PDO $db,string $kind,string $value,int $maximum,int $seconds): void {
    $now=time();
    $bucket=hash('sha256',$kind.'|'.$value.'|'.intdiv($now,$seconds));
    query($db,'DELETE FROM limits WHERE expires < ?',[$now]);
    query($db,'INSERT OR IGNORE INTO limits VALUES (?,0,?)',[$bucket,$now+$seconds]);
    query($db,'UPDATE limits SET count=count+1 WHERE bucket=?',[$bucket]);
    if ((int)query($db,'SELECT count FROM limits WHERE bucket=?',[$bucket])->fetchColumn()>$maximum) {
        reject('Too many requests. Please wait before trying again.',429);
    }
}
function receiptKey(array $input): string {
    $key=$input['token']??'';
    if (!is_string($key) || !preg_match('/^[0-9a-f]{48}$/D',$key)) reject('Invalid request reference.');
    return hash('sha256',$key);
}
function guestResult(array $row): array {
    return ['ok'=>true,'id'=>$row['id'],'kind'=>$row['kind'],'date'=>$row['date'],
        'start'=>(int)$row['start'],'hours'=>(int)$row['hours'],'status'=>$row['status'],
        'price'=>$row['price']===null?null:(int)$row['price'],'notified'=>(bool)$row['notified']];
}
function sendNotice(string $to,string $subject,string $body): bool {
    if (!$to || !function_exists('mail')) return false;
    // No guest input is used for message headers or echoed into outgoing mail.
    try {
        return @mail($to,'Complete Studio | '.$subject,$body,
            "From: Complete Studio <bookings@completestudio.com>\r\n".
            "Content-Type: text/plain; charset=UTF-8\r\nAuto-Submitted: auto-generated");
    } catch (Throwable $e) {return false;}
}
function notify(PDO $db,array $row,array $cfg,?string $token=null): bool {
    if (!$cfg['mailEnabled'] || $row['kind']==='block') return false;
    $id=$row['id'];
    $start=strtotime($row['date'].' 00:00:00')+$row['start']*3600;
    $date=date('D, M j, Y',$start).' | '.date('g:i A',strtotime($row['date'].' '.$row['start'].':00')).
        ' - '.date('g:i A',strtotime($row['date'].' '.($row['start']+$row['hours']).':00')).' Pacific time';
    $type=$row['kind']==='shoot'?'Shoot':'Experience';
    $detail="$type | $id\n$date";
    if ($row['price']!==null) $detail.="\nShoot price $".number_format((int)$row['price'])." USD";
    if ($token!==null) {
        $alert=sendNotice($cfg['recipient'],'New request '.$id,
            "A new booking request is waiting for review.\n\n$detail\n\nOpen the private inbox to review the details.\nhttps://completestudio.com/studio-bookings.html");
        query($db,'UPDATE bookings SET alerted=? WHERE id=?',[(int)$alert,$id]);
    }
    $states=[
      'pending'=>['Request received','We received your request. The date is not reserved yet. '.
          ($row['price']===null?'The studio will review your plans and confirm availability and pricing.':
           'The studio will review your shoot and let you know whether your booking is approved.')],
      'approved'=>['Booking confirmed','Your booking at Complete Studio is confirmed. Please include setup and cleanup in your reserved time.'],
      'declined'=>['Request declined','We could not confirm this request. Visit the studio page to request a different date.'],
      'cancelled'=>['Booking cancelled','This booking has been cancelled.']
    ];
    [$subject,$body]=$states[$row['status']];
    $link=$token===null?'https://completestudio.com/studio.html#booking':
        'https://completestudio.com/studio.html#booking/'.$token;
    $ok=sendNotice($row['email'],$subject.' '.$id,"$body\n\n$detail\n\n$link\n\nComplete Studio | Downtown Los Angeles");
    query($db,'UPDATE bookings SET notified=? WHERE id=? AND status=?',[(int)$ok,$id,$row['status']]);
    return $ok;
}

try {
    if (($_SERVER['REQUEST_METHOD']??'')!=='POST') reject('POST required.',405);
    if (!preg_match('~^application/json(?:;|$)~i',$_SERVER['CONTENT_TYPE']??'')) reject('JSON required.',415);
    $origin=$_SERVER['HTTP_ORIGIN']??'';
    if ($origin && $origin!=='https://completestudio.com' && $origin!=='https://www.completestudio.com'
        && !(preg_match('~^http://(?:localhost|127\.0\.0\.1)(?::\d+)?$~D',$origin)
        && $origin==='http://'.($_SERVER['HTTP_HOST']??''))) reject('Use the Studio page.',403);
    $raw=file_get_contents('php://input',false,null,0,20001);
    if (strlen($raw)>20000) reject('Request too large.',413);
    $input=json_decode($raw,true,8);
    if (!is_array($input)) reject('Invalid request.');
    $action=$input['action']??'';
    $owner=in_array($action,['inbox','configure','block','decision','testAlert'],true);
    if ($owner && !hash_equals(OWNER_HASH,hash('sha256',$_SERVER['HTTP_X_STUDIO_KEY']??''))) {
        reject('Sign in with the private booking key.',403);
    }
    if (!$owner && !in_array($action,['availability','request','status'],true)) reject('Unknown request.');
    $db=store();
    $today=date('Y-m-d');
    $min=date('Y-m-d',strtotime('+1 day'));
    $max=date('Y-m-d',strtotime('+1 year'));
    $cfg=config($db);
    if ($action==='testAlert') {
        if (!$cfg['mailEnabled']) reject('Enable email with the studio inbox first.');
        limitRequests($db,'owner','test',1,300);
        $code=strtoupper(bin2hex(random_bytes(5)));
        $sent=sendNotice($cfg['recipient'],'Booking desk test '.$code,
            "Booking alerts for Complete Studio are connected to this inbox.\n\n".
            "This is a test. No space was reserved and no payment was taken.\n\n".
            "Use your private access file to open the booking desk.\nhttps://completestudio.com/studio-bookings.html");
        respond(['ok'=>true,'notified'=>$sent,'code'=>$code]);
    }
    if ($action==='configure') {
        $email=field($input,'recipient',254,false);
        if ($email!=='') address($email);
        $rates=$input['rates']??null;
        if ($rates!==null) {
            if (!is_array($rates)||count($rates)!==count(LENGTHS)) reject('Invalid rates.');
            foreach (LENGTHS as $duration) {
                $n=$rates[$duration]??null;
                if (!is_int($n)||$n<1||$n>999999) reject('Invalid rates.');
            }
        }
        $settings=['recipient'=>$email,'rates'=>$rates,'enabled'=>($input['enabled']??false)===true,
            'mailEnabled'=>($input['mailEnabled']??false)===true && $email!=='' && function_exists('mail')];
        query($db,'INSERT OR REPLACE INTO config VALUES (1,?)',[json_encode($settings,JSON_THROW_ON_ERROR)]);
        respond(['ok'=>true]+$settings);
    }
    if ($action==='inbox') {
        $rows=$db->query('SELECT id,date,start,hours,kind,project,name,email,people,notes,status,price,created,notified,alerted
            FROM bookings ORDER BY created DESC')->fetchAll();
        foreach ($rows as &$row) {
            $row['notified']=(bool)$row['notified'];
            $row['alerted']=(bool)$row['alerted'];
        }
        respond(['ok'=>true,'today'=>$today,'entries'=>$rows,'mailAvailable'=>function_exists('mail')]+$cfg);
    }
    if ($action==='status') {
        $row=query($db,'SELECT * FROM bookings WHERE receipt=?',[receiptKey($input)])->fetch();
        if (!$row) reject('We could not find that request. Check the full link.',404);
        respond(guestResult($row));
    }
    if (!$owner && !$cfg['enabled']) reject('The booking desk is temporarily unavailable. Please try again later.',503);
    if ($action==='availability') {
        $busy=query($db,"SELECT date,start,hours FROM bookings WHERE status IN ('approved','blocked')
            AND date>=? AND date<=? ORDER BY date,start",[$min,$max])->fetchAll();
        respond(['ok'=>true,'first'=>$min,'last'=>$max,'busy'=>$busy,'rates'=>$cfg['rates'],
            'shootTimes'=>SHOOT_TIMES,'opens'=>8,'closes'=>22]);
    }
    $db->exec('BEGIN IMMEDIATE');
    if ($action==='decision') {
        $id=field($input,'id',24);
        $row=query($db,'SELECT * FROM bookings WHERE id=?',[$id])->fetch();
        if (!$row) reject('Request not found.',404);
        $status=field($input,'status',12);
        $allowed=['pending'=>['approved','declined'],'approved'=>['cancelled'],'blocked'=>['cancelled']];
        if (!in_array($status,$allowed[$row['status']]??[],true)) reject('This request has already been updated. Refresh the inbox.',409);
        if ($status==='approved') {
            if (strtotime($row['date'].' '.$row['start'].':00')<=time()) reject('The requested start time has passed.',409);
            checkOpen($db,$row['date'],(int)$row['start'],(int)$row['hours']);
        }
        query($db,'UPDATE bookings SET status=?,notified=0 WHERE id=?',[$status,$id]);
        $db->exec('COMMIT');
        $row['status']=$status;
        respond(['ok'=>true,'notified'=>notify($db,$row,$cfg)]);
    }
    $block=$action==='block';
    $receipt=$block?null:receiptKey($input);
    if (!$block) {
        $existing=query($db,'SELECT * FROM bookings WHERE receipt=?',[$receipt])->fetch();
        if ($existing) respond(guestResult($existing));
    }
    $date=field($input,'date',10);
    dateRange($date,$block?$today:$min,$max);
    $start=$input['start']??null;
    $hours=$input['hours']??null;
    if (!is_int($start)||!is_int($hours)||$start<0||$hours<1||$start>23||$hours>24||$start+$hours>24) reject('Choose a valid time range.');
    $notes=field($input,'notes',2000,false);
    $id='CS-'.strtoupper(bin2hex(random_bytes(6)));
    $created=gmdate('c');
    $name=$email=$project='';$people=0;$price=null;
    $status='blocked';$kind='block';
    if (!$block) {
        $kind=field($input,'kind',10);
        $shoot=$kind==='shoot';
        if (!in_array($kind,['shoot','event'],true)||$start<8||$start+$hours>22||
            ($shoot && !in_array($start,SHOOT_TIMES,true))||
            !in_array($hours,$shoot?LENGTHS:[2,4,6,8,10,12],true)) reject('Choose a valid start time and duration.');
        $name=field($input,'name',80);
        $email=address(field($input,'email',254));
        $project=field($input,'project',60);
        if (!in_array($project,$shoot?SHOOTS:EXPERIENCES,true)) reject('Choose a project type.');
        $people=$input['people']??null;
        if (!is_int($people)||$people<1||$people>9999) reject('Enter the expected number of people.');
        $price=$shoot?($cfg['rates'][$hours]??null):null;
        if (($input['price']??null)!==$price) reject('The rate changed. Please review the current price.',409);
        $status='pending';
        limitRequests($db,'source',$_SERVER['REMOTE_ADDR']??'local',8,3600);
        limitRequests($db,'email',strtolower($email),4,3600);
        limitRequests($db,'studio','requests',4,60);
    }
    checkOpen($db,$date,$start,$hours);
    $row=compact('id','date','start','hours','kind','project','name','email','notes','people','receipt','price','status','created');
    $cols=implode(',',array_keys($row));
    $bindings=':'.implode(',:',array_keys($row));
    query($db,"INSERT INTO bookings ($cols) VALUES ($bindings)",$row);
    $db->exec('COMMIT');
    if ($block) respond(['ok'=>true,'id'=>$id,'notified'=>false]);
    $row['notified']=notify($db,$row,$cfg,$input['token']);
    respond(guestResult($row),201);
} catch (Throwable $e) {
    if (isset($db)) {try {$db->exec('ROLLBACK');} catch (Throwable $ignored) {}}
    error_log('Studio bookings: '.get_class($e).' at line '.$e->getLine());
    reject('Booking is temporarily unavailable. Please try again.',503);
}
