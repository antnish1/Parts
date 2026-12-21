import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const respond = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const normalise = (value: unknown) => String(value ?? '').trim().replace(/\s+/g,'').toUpperCase();
const VALID = new Set(['branch','admin','manager','super','director','developer','hq','viewer']);

type Master = { PartNo: string; Description: string | null; DNP: number | string | null; Cat1: string | null; Cat2: string | null };
const columns = 'PartNo,Description,DNP,Cat1,Cat2,PartNoNormalized';
const mapPart = (r: Master) => ({
  part_no: normalise(r.PartNo), description: r.Description || '', dnp: Number(r.DNP || 0),
  cat1: r.Cat1 || null, cat2: r.Cat2 || null,
});
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return respond({ok:false,error:'Method not allowed'},405);
  try {
    const url = Deno.env.get('SUPABASE_URL') || '';
    const anon = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    // This project's user access tokens use ES256 signing keys. The legacy
    // Edge gateway verify_jwt check rejects these tokens before code runs.
    // verify_jwt=false is safe here ONLY because every request must pass
    // GoTrue's signed-token validation below, before service-role access.
    const authorization = req.headers.get('Authorization') || '';
    const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!bearer) return respond({ok:false,error:'Sign in required'},401);
    const userClient = createClient(url,anon);
    const {data: {user},error:userError} = await userClient.auth.getUser(bearer[1]);
    if(userError || !user) return respond({ok:false,error:'Sign in required'},401);
    const admin = createClient(url,service);
    const {data:profile,error:profileError} = await admin.from('portal_profiles')
      .select('id,role,is_active,branch').eq('auth_user_id',user.id).maybeSingle();
    if(profileError || !profile?.is_active || !VALID.has(String(profile.role).toLowerCase()))
      return respond({ok:false,error:'You do not have permission to look up parts'},403);
    const body = await req.json().catch(()=>({}));
    const action = String(body.action || 'lookup').toLowerCase();
    if (action === 'suggest') {
      const term=normalise(body.query).slice(0,40);
      if(term.length<2) return respond({ok:true,suggestions:[]});
      // Escape wildcards so user-entered % and _ cannot turn into a broad scan.
      const escaped=term.replace(/[\\%_]/g, (c)=>'\\'+c);
      const prefix=await admin.from('part_master').select(columns).ilike('PartNoNormalized',escaped+'%').limit(10).order('PartNo');
      if(prefix.error) throw prefix.error;
      let rows=(prefix.data||[]) as Master[];
      if(rows.length<8) {
        const contains=await admin.from('part_master').select(columns).ilike('PartNoNormalized','%'+escaped+'%').limit(12).order('PartNo');
        if(contains.error) throw contains.error;
        const found=new Set(rows.map(x=>normalise(x.PartNo)));
        for(const row of (contains.data||[]) as Master[]) if(!found.has(normalise(row.PartNo))) {rows.push(row);found.add(normalise(row.PartNo));}
      }
      return respond({ok:true,suggestions:rows.slice(0,12).map(mapPart)});
    }
    if(action==='inventory') {
      const parts=[...new Set((Array.isArray(body.partNos)?body.partNos:[])
        .map(normalise).filter((p:string)=>p.length>0&&p.length<=50))].slice(0,100);
      const quantities:Record<string,number|null>={};
      for(let i=0;i<parts.length;i+=5) {
        await Promise.all(parts.slice(i,i+5).map(async (p:string)=>{
          const snapshot=await admin.rpc('portal_diary_stock_snapshot',{p_part:p});
          if(snapshot.error) throw snapshot.error;
          const rows=(snapshot.data||[]) as Array<{qty:number|string}>;
          quantities[p]=rows.length ? rows.reduce((sum,row)=>sum+Number(row.qty||0),0) : null;
        }));
      }
      return respond({ok:true,quantities});
    }
    if(action!=='lookup') return respond({ok:false,error:'Unsupported action'},400);
    const partNo=normalise(body.partNo).slice(0,50);
    if(!partNo) return respond({ok:false,error:'Part number required'},400);
    const part=await admin.from('part_master').select(columns).eq('PartNoNormalized',partNo).limit(1).maybeSingle();
    if(part.error) throw part.error;
    if(!part.data) return respond({ok:true,part:null,stock:null});
    const snapshot=await admin.rpc('portal_diary_stock_snapshot',{p_part:partNo});
    if(snapshot.error) throw snapshot.error;
    const branches=(snapshot.data||[]).map((r: {branch_key:string;report_date:string;qty:number|string;reported:boolean})=>({
      branch:r.branch_key, reportDate:r.report_date, qty:Number(r.qty||0), reported:Boolean(r.reported),
    }));
    const jabalpur=branches.find((b: {branch:string})=>b.branch==='JABALPUR_PARTS') || null;
    const totals=branches.reduce((a: number,b: {qty:number})=>a+b.qty,0);
    const profileBranch=String(profile.branch||'');
    const branchTag=normalise(profileBranch).replace(/[^A-Z0-9]/g,'');
    const group=(branchTag.startsWith('JABALPUR')||branchTag==='WARRANTY') ? 'JABALPUR' : profileBranch;
    const requestBranch=String(body.branch||'').trim();
    const scope=profile.role==='admin'||profile.role==='developer'||profile.role==='director'
      ? (requestBranch||group) : group;
    const pipeline=await admin.rpc('portal_diary_order_pipeline',{p_part:partNo,p_branch:scope});
    if(pipeline.error) throw pipeline.error;
    const lineRows=(pipeline.data||[]) as Array<{branch:string;pending_qty:number|string;transit_qty:number|string}>;
    const transitQty=lineRows.reduce((s,r)=>s+Number(r.transit_qty||0),0);
    const pendingQty=lineRows.reduce((s,r)=>s+Number(r.pending_qty||0),0);
    return respond({ok:true,part:mapPart(part.data as Master),stock:{
      jabalpur:jabalpur?{qty:jabalpur.qty,reportDate:jabalpur.reportDate,reported:jabalpur.reported}:null,
      pendingQty,transitQty,pipelineBranches:lineRows.map(r=>({branch:r.branch,pendingQty:Number(r.pending_qty||0),transitQty:Number(r.transit_qty||0)})),
      totalQty:totals, branches, branchCount:branches.length, datesDiffer:new Set(branches.map((b: {reportDate:string})=>b.reportDate)).size>1,
    }});
  } catch(error) {
    console.error('diary-part-action',error instanceof Error?error.message:error);
    return respond({ok:false,error:'Part details or stock could not be loaded. Please retry.'},500);
  }
});