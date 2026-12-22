#!/bin/bash
# [VI] Hỏi khóa LiveKit Cloud, thử khóa với máy chủ LiveKit, ghi vào .env rồi khởi động lại web, worker, caddy. Khóa
#      không hiện ra màn hình và không vào lịch sử lệnh.
# [EN] Asks for the LiveKit Cloud keys, checks them against LiveKit, saves them to .env and restarts web, worker and
#      caddy. The secret is never echoed and never reaches shell history.
set -euo pipefail
cd "$(dirname "$0")/../.."
# [VI] --tu-file: đọc 3 dòng LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET từ stdin thay vì hỏi.
# [EN] --tu-file: read the three LIVEKIT_* lines from stdin instead of asking.
if [ "${1:-}" = "--tu-file" ]; then
  input=$(tr -d "\r\"'")
  pick() { printf "%s\n" "$input" | sed -n "s/^.*$1=//p" | head -n 1; }
  url=$(pick LIVEKIT_URL); key=$(pick LIVEKIT_API_KEY); secret=$(pick LIVEKIT_API_SECRET)
else
  read -rp "Project URL (wss://...livekit.cloud): " url
  read -rp "API Key: " key
  read -rsp "API Secret (không hiện khi dán): " secret; echo
fi
host=${url#*://}; host=${host%%/*}; host=$(printf %s "$host" | tr -d '[:space:]')
[[ $host =~ ^[a-z0-9.-]+\.livekit\.cloud$ ]] || { echo "Project URL không đúng dạng wss://<tên>.livekit.cloud"; exit 1; }
key=$(printf %s "$key" | tr -d '[:space:]')
secret=$(printf %s "$secret" | tr -d '[:space:]')
[[ $key =~ ^[A-Za-z0-9]+$ && $secret =~ ^[A-Za-z0-9_-]+$ ]] || { echo "API Key hoặc API Secret có ký tự lạ, hãy chép lại."; exit 1; }
LK_HOST=$host LK_KEY=$key LK_SECRET=$secret node -e '
const c=require("crypto"),fs=require("fs"),{LK_HOST:h,LK_KEY:k,LK_SECRET:s}=process.env;
const b=o=>Buffer.from(JSON.stringify(o)).toString("base64url"),n=Math.floor(Date.now()/1000);
const p=b({alg:"HS256",typ:"JWT"})+"."+b({iss:k,sub:k,nbf:n-10,exp:n+60,video:{roomList:true}});
const t=p+"."+c.createHmac("sha256",s).update(p).digest("base64url");
fetch(`https://${h}/twirp/livekit.RoomService/ListRooms`,{method:"POST",headers:{authorization:"Bearer "+t,"content-type":"application/json"},body:"{}"}).then(r=>{
  if(!r.ok){console.log("LiveKit từ chối khóa (mã "+r.status+"). Chưa lưu gì, hãy kiểm tra lại.");process.exit(1)}
  let e=fs.readFileSync(".env","utf8");
  for(const [a,v] of [["LIVEKIT_CLOUD_HOST",h],["LIVEKIT_API_KEY",k],["LIVEKIT_API_SECRET",s]]){
    const x=new RegExp("^"+a+"=.*$","m");e=x.test(e)?e.replace(x,()=>a+"="+v):e.replace(/\n*$/,"\n")+a+"="+v+"\n"}
  fs.writeFileSync(".env",e,{mode:0o600});console.log("Khóa đúng, đã lưu. Đang khởi động lại...");
}).catch(()=>{console.log("Không nối được tới "+h);process.exit(1)})'
sh infra/demo/dc.sh up -d --no-build --wait --remove-orphans web worker caddy >/dev/null 2>&1 || { echo "Khởi động lại bị lỗi, hãy báo cho người phụ trách."; exit 1; }
docker stop ttt-livekit-1 >/dev/null 2>&1 || true
echo "XONG: đã bật gọi video."
