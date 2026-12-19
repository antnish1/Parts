import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const iso = (d: Date) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const display = (s: string) => s.split('-').reverse().join('/');
function previousMonth() {
  const now = new Date();
  return [iso(new Date(now.getFullYear(), now.getMonth()-1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))];
}
export function TrackDateFilter({from,to,onChange}: {from:string;to:string;onChange:(from:string,to:string)=>void}) {
  const [open,setOpen] = useState(false);
  const [custom,setCustom] = useState(false);
  const [end,setEnd] = useState('');
  const [month,setMonth] = useState(new Date());
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const last = previousMonth();
  const label = !from && !to ? 'All' : from===last[0] && to===last[1] ? 'Last Month' : [from,to].filter(Boolean).map(display).join(' – ');
  useEffect(()=>{
    if(!open) return;
    const outside = (e: PointerEvent) => { if(!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if(e.key==='Escape'){setOpen(false);trigger.current?.focus();} };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[open]);
  const y=month.getFullYear(), m=month.getMonth();
  const offset=new Date(y,m,1).getDay(), count=new Date(y,m+1,0).getDate();
  function finish(a:string,b:string){onChange(a,b);setOpen(false);trigger.current?.focus();}
  return <div className="track-date-filter" ref={root}>
    <button ref={trigger} type="button" className="track-date-trigger" aria-expanded={open} aria-label={'Date filter: '+label} onClick={()=>{setOpen(!open);setCustom(false);setEnd('');}}><CalendarDays size={16}/><span className="track-date-label" title={label}>{label}</span><ChevronDown size={14} className="track-date-chevron"/></button>
    {open && <div className="track-date-popup" role="dialog" aria-label="Date filter">
      {!custom ? <div className="track-date-options">
        <button type="button" onClick={()=>finish('','')}>All</button>
        <button type="button" onClick={()=>finish(last[0],last[1])}>Last Month</button>
        <button type="button" onClick={()=>{setCustom(true);setEnd('');setMonth(to?new Date(to+'T12:00:00'):new Date());}}>Custom</button>
      </div> : <>
        <div className="track-date-fields"><span><small>To date · first</small><strong>{end?display(end):'Select date'}</strong></span><span><small>From date · second</small><strong>Select date</strong></span></div>
        <p className="track-date-hint" aria-live="polite">{end?'Select From date':'Select To date'}</p>
        <div className="track-calendar-nav"><button type="button" aria-label="Previous month" onClick={()=>setMonth(new Date(y,m-1,1))}><ChevronLeft size={18}/></button><strong>{month.toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</strong><button type="button" aria-label="Next month" onClick={()=>setMonth(new Date(y,m+1,1))}><ChevronRight size={18}/></button></div>
        <div className="track-calendar-grid">
          {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d=><span key={d}>{d}</span>)}
          {Array.from({length:offset},(_,i)=><span key={'blank'+i}/>)}
          {Array.from({length:count},(_,i)=>{const d=iso(new Date(y,m,i+1));return <button key={d} type="button" aria-label={display(d)} aria-pressed={d===end} disabled={!!end&&d>end} data-selected={d===end} data-range={!!from&&!!to&&d>=from&&d<=to&&!end} onClick={()=>end?finish(d,end):setEnd(d)}>{i+1}</button>;})}
        </div>
        <button type="button" className="track-date-reset" onClick={()=>setEnd('')}>Reset selection</button>
      </>}
    </div>}
  </div>;
}
