import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { AppIcon } from '@/components/AppIcon';
import { useAuth } from '@/auth/AuthProvider';
import { addShortage, diaryToday, editShortage, getDiary, lookupDiaryPart, suggestDiaryParts, makeDraft, storeDiaryDraft, diaryGroup, diaryLabel, type DiaryItem, type DiaryStock } from '@/services/partsDiary';
import type { PartLookup } from '@/services/newOrder';

type Tab = 'Today' | 'Pending' | 'History';
const navy = '#173B72';
export default function PartsDiaryScreen() {
  const { profile, role } = useAuth();
  const branch = profile?.branch || '';
  const client = useQueryClient();
  const allowed=['branch','manager','admin','developer','viewer','director','super'].includes(role||'');
  const canAdd=role==='branch';
  const canMaintain=(item:DiaryItem)=>item.created_by===profile?.id || role==='developer' || role==='admin' ||
    (role==='manager'&&diaryGroup(item.branch)===diaryGroup(branch));
  const canConvert=(item:DiaryItem)=>['branch','manager','admin','developer'].includes(role||'') &&
    (['admin','developer'].includes(role||'') || diaryGroup(item.branch)===diaryGroup(branch));
  const query = useQuery({ queryKey: ['mobile-diary', branch], queryFn: () => getDiary(branch), enabled: allowed && !!branch, refetchInterval: 30000 });
  const [tab,setTab] = useState<Tab>('Today');
  const [search,setSearch] = useState('');
  const [addOpen,setAddOpen] = useState(false);
  const [part,setPart] = useState('');
  const [debounced,setDebounced] = useState('');
  const [chosenPart,setChosenPart] = useState('');
  const [listOpen,setListOpen] = useState(true);
  const [stockExpanded,setStockExpanded] = useState(false);
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(part.trim().toUpperCase()),300);return ()=>clearTimeout(timer);},[part]);
  const suggestionQuery=useQuery({queryKey:['diary-suggestions',debounced],queryFn:()=>suggestDiaryParts(debounced),enabled:addOpen&&debounced.length>=2,staleTime:60000,retry:1});
  const suggestions=suggestionQuery.data||[];
  useEffect(()=>{if(!addOpen||chosenPart||!debounced)return;const exact=suggestions.find(p=>p.part_no===debounced.replace(/\\s+/g,''));if(exact)setChosenPart(exact.part_no);},[suggestions,debounced,chosenPart,addOpen]);
  const partDetailQuery=useQuery({queryKey:['diary-part-detail',chosenPart,branch],queryFn:()=>lookupDiaryPart(chosenPart,branch),enabled:addOpen&&!!chosenPart,staleTime:30000,retry:1});
  const confirmedPart=partDetailQuery.data?.part;
  const partVerified=!!confirmedPart&&confirmedPart.part_no===part.trim().replace(/\\s+/g,'').toUpperCase();
  function chooseSuggestion(p:PartLookup){setPart(p.part_no);setChosenPart(p.part_no);setListOpen(false);}
  function changePart(v:string){setPart(v.toUpperCase());setChosenPart('');setListOpen(true);setStockExpanded(false);}
  const [inspection,setInspection] = useState<DiaryItem|null>(null);
  const inspectQuery=useQuery({queryKey:['diary-row-stock',inspection?.part_no,inspection?.branch],queryFn:()=>lookupDiaryPart(inspection!.part_no,inspection!.branch),enabled:!!inspection,staleTime:30000});
  const [kind,setKind] = useState<'Stock'|'Customer'>('Stock');
  const [shortage,setShortage] = useState('1');
  const [customer,setCustomer] = useState('');
  const [machine,setMachine] = useState('');
  const [remarks,setRemarks] = useState('');
  const [selected,setSelected] = useState<Record<string,boolean>>({});
  const [orderQty,setOrderQty] = useState<Record<string,string>>({});
  const [editing,setEditing] = useState<DiaryItem|null>(null);
  const [editQty,setEditQty] = useState('');
  const [editRemark,setEditRemark] = useState('');
  const today = diaryToday();
  const rows = query.data || [];
  const pending = rows.filter((item) => !item.cancelled_at && item.unresolved_qty>0);
  const visible = useMemo(() => rows.filter((item) => {
    if (tab==='Today' && (item.entry_date!==today||!!item.cancelled_at)) return false;
    if (tab==='Pending' && (item.cancelled_at || item.unresolved_qty<=0)) return false;
    const s=search.trim().toLowerCase();
    return !s || [item.part_no,item.description,item.customer_name,item.machine_no,item.remarks]
      .some((value)=>String(value||'').toLowerCase().includes(s));
  }),[rows,tab,today,search]);
  const selection=pending.filter((item)=>selected[item.id]&&canConvert(item));
  const invalidate=()=>client.invalidateQueries({queryKey:['mobile-diary',branch]});
  const add=useMutation({
    mutationFn:()=>addShortage({ branch, profileId: profile!.id, partNo:part, requirementFor:kind,
      qty:Number(shortage), customer, machine, remarks }),
    onSuccess:()=>{ setAddOpen(false);setPart('');setChosenPart('');setShortage('1');setCustomer('');setMachine('');setRemarks('');void invalidate(); },
    onError:(error)=>Alert.alert('Could not save diary', error instanceof Error?error.message:'Please try again.'),
  });
  const update=useMutation({
    mutationFn:(cancelled:boolean)=>editShortage(editing!.id,Number(editQty),editRemark,cancelled),
    onSuccess:()=>{setEditing(null);void invalidate();},
    onError:(error)=>Alert.alert('Could not update diary', error instanceof Error?error.message:'Please try again.'),
  });
  const duplicates=pending.filter((item)=>item.part_no===part.replace(/\s+/g,'').toUpperCase() && item.requirement_for===kind && (kind==='Stock'||(item.customer_name||'').trim().toLowerCase()===customer.trim().toLowerCase()));
  function createOrder(items:DiaryItem[]=selection) {
    try {
      if(!items.length||items.some(item=>!canConvert(item)))throw new Error('Order conversion not permitted.');
      const orderBranch=['admin','developer'].includes(role||'')?items[0].branch:branch;
      const draft=makeDraft(orderBranch,items,Object.fromEntries(selection.map((item)=>[item.id,orderQty[item.id]||String(item.unresolved_qty)])));
      storeDiaryDraft(draft);
      router.push({ pathname:'/orders/new',params:{fromDiary:'1'} });
    } catch(error) {
      Alert.alert('Review selected parts',error instanceof Error?error.message:'Unable to prepare order.');
    }
  }
  if(!allowed) return <Screen title="Parts Diary"><Text style={styles.muted}>You do not have access to the shared diary.</Text></Screen>;
  return <Screen brandHeader title="Daily Parts Diary" right={canAdd?<Pressable style={styles.addTop} onPress={()=>setAddOpen(true)}><AppIcon name="package" color="#fff" size={16}/><Text style={styles.addTopText}>Add</Text></Pressable>:undefined}>
    <View style={styles.hero}>
      <View style={styles.heroIcon}><AppIcon name="clipboardCheck" size={24} color="#D7E9FF"/></View>
      <View style={{flex:1}}><Text style={styles.heroKicker}>PARTS CONNECT · OPERATIONS</Text><Text style={styles.heroTitle}>Branch Shortage Register</Text><Text style={styles.heroSubtitle}>Record shortages now. Decide order quantities later.</Text></View>
    </View>
    <Text style={styles.caption}>{diaryLabel(branch)}  ·  Shared diary  ·  {today.split('-').reverse().join('/')}</Text>
    <View style={styles.stats}>
      <Stat label="Today" value={rows.filter((r)=>r.entry_date===today&&!r.cancelled_at).length}/>
      <Stat label="Pending" value={pending.length}/>
      <Stat label="Ordered" value={rows.filter((r)=>r.converted_qty>0).length}/>
    </View>
    <View style={styles.tabs}>
      {(['Today','Pending','History'] as Tab[]).map((value)=><Pressable key={value} onPress={()=>setTab(value)} style={[styles.tab,tab===value&&styles.activeTab]}>
        <Text style={[styles.tabText,tab===value&&styles.activeTabText]}>{value}</Text>
      </Pressable>)}
    </View>
    <TextInput accessibilityLabel="Search parts diary" value={search} onChangeText={setSearch} style={styles.search} placeholder="Search part, customer or machine" placeholderTextColor="#94A3B8" />
    {query.isLoading?<ActivityIndicator color={navy} style={{marginTop:24}}/>:query.isError?
      <Text style={styles.error}>Diary unavailable. {query.error instanceof Error?query.error.message:'Check the database migration and connection.'}</Text>:
      visible.length===0?<View style={styles.emptyCard}><View style={styles.emptyIcon}><AppIcon name="clipboardCheck" size={26} color={navy}/></View><Text style={styles.emptyTitle}>{tab==='Today'?'Diary ready for entries':tab==='Pending'?'No outstanding shortages':'No matching diary records'}</Text><Text style={styles.empty}>Record parts as they become short. All authorized users in your branch share this register.</Text>{canAdd&&tab==='Today'?<Pressable style={styles.emptyAction} onPress={()=>setAddOpen(true)}><Text style={styles.emptyActionText}>+ Record first shortage</Text></Pressable>:null}</View>:
      visible.map((item)=>{
        const canSelect=canConvert(item)&&!item.cancelled_at&&item.unresolved_qty>0;
        return <View key={item.id} style={styles.card}>
          <View style={styles.cardHead}>
            {canSelect?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:!!selected[item.id]}} onPress={()=>{
              setSelected((prev)=>({...prev,[item.id]:!prev[item.id]}));
              setOrderQty((prev)=>({...prev,[item.id]:prev[item.id]||String(item.unresolved_qty)}));
            }} style={[styles.check,selected[item.id]&&styles.checked]}>
              {selected[item.id]?<Text style={styles.checkMark}>✓</Text>:null}
            </Pressable>:null}
            <View style={{flex:1}}><Text style={styles.partNo}>{item.part_no}</Text><Text style={styles.description}>{item.description}</Text></View>
            <View style={[styles.kind, item.requirement_for==='Customer'&&styles.customerKind]}>
              <Text style={styles.kindText}>{item.requirement_for.toUpperCase()}</Text>
            </View>
          </View>
          {item.customer_name?<Text style={styles.meta}>{item.customer_name}{item.machine_no?' · '+item.machine_no:''}</Text>:null}
          <View style={styles.qtyPanel}>
            <Stat label="Shortage" value={item.shortage_qty}/><Stat label="Ordered" value={item.converted_qty}/><Stat label="Pending" value={item.unresolved_qty}/>
          </View>
          {selected[item.id]&&canSelect?<View style={styles.orderRow}><Text style={styles.qtyLabel}>Final Order Qty</Text>
            <TextInput keyboardType="number-pad" value={orderQty[item.id]||String(item.unresolved_qty)} onChangeText={(v)=>setOrderQty((old)=>({...old,[item.id]:v.replace(/[^0-9]/g,'')}))}
              style={styles.qtyInput} accessibilityLabel={'Order quantity for '+item.part_no}/></View>:null}
          {item.remarks?<Text style={styles.meta}>{item.remarks}</Text>:null}
          <View style={styles.footer}>
            <Text style={styles.date}>{item.entry_date}</Text>
            <Text style={[styles.status,item.unresolved_qty<=0&&styles.covered]}>{item.cancelled_at?'Cancelled':item.unresolved_qty>0?'Pending':'Covered'}</Text>
            <Pressable onPress={()=>setInspection(item)}><Text style={styles.editLink}>Stock</Text></Pressable>
            {canMaintain(item)&&!item.cancelled_at?<Pressable onPress={()=>{setEditing(item);setEditQty(String(item.shortage_qty));setEditRemark(item.remarks);}}><Text style={styles.editLink}>Edit</Text></Pressable>:null}
            {canMaintain(item)&&canSelect&&item.converted_qty===0&&item.resolved_qty===0?<Pressable onPress={()=>Alert.alert('Delete shortage','Remove this entry from active diary? Audit history is preserved.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>{void editShortage(item.id,item.shortage_qty,item.remarks,true).then(()=>void invalidate()).catch(e=>Alert.alert('Cannot delete',String(e.message||e)));}}])}><Text style={styles.editLink}>Delete</Text></Pressable>:null}
            {canSelect?<Pressable onPress={()=>createOrder([item])}><Text style={styles.editLink}>Convert</Text></Pressable>:null}
          </View>
        </View>;
      })}
    {selection.length>0?<View style={styles.convertBar}>
      <Text style={styles.selectedLabel}>{selection.length} selected</Text>
      <Pressable onPress={()=>createOrder()} style={styles.convertButton}><AppIcon name="package" color="#fff" size={16}/><Text style={styles.convertText}>Create New Order</Text></Pressable>
    </View>:null}
    <Modal visible={!!inspection} transparent animationType="slide" onRequestClose={()=>setInspection(null)}>
      <View style={styles.modalBackdrop}><ScrollView style={{maxHeight:'90%',width:'100%'}} contentContainerStyle={styles.modalCard}>
        <View style={styles.modalHead}><View style={{flex:1}}><Text style={styles.modalKicker}>STOCK & ORDER PIPELINE</Text><Text style={styles.modalTitle}>{inspection?.part_no}</Text><Text style={styles.modalSubtitle}>{inspection?.description}</Text></View><Pressable onPress={()=>setInspection(null)}><AppIcon name="x" color="#64748B" size={20}/></Pressable></View>
        {inspectQuery.isFetching?<ActivityIndicator color={navy}/>:inspectQuery.data?.stock?<StockPanel stock={inspectQuery.data.stock} expanded={stockExpanded} onToggle={()=>setStockExpanded(v=>!v)}/>:<Text style={styles.suggestionInfo}>Stock not available.</Text>}
        <Pressable style={styles.primaryBtn} onPress={()=>setInspection(null)}><Text style={styles.primaryText}>Close</Text></Pressable>
      </ScrollView></View>
    </Modal>
    <Modal visible={addOpen} transparent animationType="slide" onRequestClose={()=>setAddOpen(false)}>
      <View style={styles.modalBackdrop}><ScrollView style={{maxHeight:"90%", width:"100%"}} contentContainerStyle={styles.modalCard} keyboardShouldPersistTaps="handled">
        <View style={styles.modalHead}><View style={{flex:1}}><Text style={styles.modalKicker}>NEW BRANCH REQUIREMENT</Text><Text style={styles.modalTitle}>Record Part Shortage</Text><Text style={styles.modalSubtitle}>Search the part master and verify stock.</Text></View><Pressable onPress={()=>setAddOpen(false)} style={styles.closeIcon}><AppIcon name="x" color="#64748B" size={21}/></Pressable></View>
        <View><Text style={styles.fieldLabel}>PART NUMBER *</Text>
          <View style={styles.partSearchRow}><AppIcon name="search" size={18} color="#376b9f"/><TextInput value={part} onChangeText={changePart} autoCapitalize="characters" autoCorrect={false} placeholder="Type part number (e.g. 400/22222)" placeholderTextColor="#94A3B8" style={styles.partSearchInput}/>{part.length>0?<Pressable onPress={()=>changePart('')}><AppIcon name="x" color="#94A3B8" size={16}/></Pressable>:null}</View>
          {listOpen&&part.trim().length>=2&&!partVerified?<View style={styles.suggestionPanel}>
           {suggestionQuery.isFetching?<Text style={styles.suggestionInfo}>Searching Part Master…</Text>:suggestionQuery.isError?<Text style={styles.lookupError}>Lookup temporarily unavailable. Retry your search.</Text>:suggestions.length===0?<Text style={styles.suggestionInfo}>No matching part found.</Text>:
            suggestions.map(p=><Pressable key={p.part_no} onPress={()=>chooseSuggestion(p)} style={styles.suggestionRow}><View style={{flex:1}}><Text style={styles.suggestionPart}>{p.part_no}</Text><Text style={styles.suggestionDescription} numberOfLines={2}>{p.description||'Description not available'}</Text></View><AppIcon name="chevronRight" size={17} color={navy}/></Pressable>)}
          </View>:null}
        </View>
        <View style={[styles.verifiedPanel,partVerified&&styles.verifiedPanelActive]}>
          <View style={styles.verifiedIcon}><AppIcon name={partVerified?'check':'package'} size={18} color={partVerified?'#17835b':navy}/></View>
          <View style={{flex:1}}>
           {partVerified?<><Text style={styles.verifiedTitle}>{confirmedPart?.part_no}  ✓ Verified</Text><Text style={styles.verifiedDescription}>{confirmedPart?.description}</Text><Text style={styles.verifiedMeta}>DNP ₹{Number(confirmedPart?.dnp||0).toLocaleString('en-IN')} · {confirmedPart?.cat1||confirmedPart?.cat2||'Part Master'}</Text></>:<><Text style={styles.verifiedTitle}>Part verification</Text><Text style={styles.verifiedMeta}>{partDetailQuery.isFetching?'Fetching description and stock…':'Select a suggested part to see its description.'}</Text></>}
          </View>
        </View>
        {partVerified?<View style={styles.stockWrap}>
          {partDetailQuery.isFetching?<ActivityIndicator color={navy}/>:partDetailQuery.data?.stock?<StockPanel stock={partDetailQuery.data.stock} expanded={stockExpanded} onToggle={()=>setStockExpanded(v=>!v)}/>:<Text style={styles.suggestionInfo}>Stock report not available.</Text>}
        </View>:null}
        {duplicates.length>0?<Text style={styles.warning}>This part already has {duplicates.length} open shortage(s). Save only if this is an additional requirement.</Text>:null}
        <Text style={styles.fieldLabel}>Requirement For</Text><View style={styles.segment}>
          {(['Stock','Customer'] as const).map((value)=><Pressable key={value} onPress={()=>setKind(value)} style={[styles.segmentBtn,kind===value&&styles.segmentActive]}>
            <Text style={[styles.segmentText,kind===value&&styles.segmentTextActive]}>{value.toUpperCase()}</Text></Pressable>)}
        </View>
        {kind==='Customer'?<><Field label="Customer Name" value={customer} onChangeText={setCustomer} placeholder="Customer name"/><Field label="Machine Number" value={machine} onChangeText={setMachine} autoCapitalize="characters" placeholder="Machine number"/></>:null}
        <Field label="Physical Shortage Qty" value={shortage} onChangeText={(v)=>setShortage(v.replace(/[^0-9]/g,''))} keyboardType="number-pad"/>
        <Field label="Remarks (optional)" value={remarks} onChangeText={setRemarks} placeholder="Reason for shortage"/>
        <Text style={styles.helperNote}>Physical shortage is recorded now. Final Order Qty is decided during review.</Text>
        <Pressable disabled={add.isPending||!partVerified||!Number.isInteger(Number(shortage))||Number(shortage)<1||kind==='Customer'&&!customer.trim()} onPress={()=>add.mutate()} style={[styles.primaryBtn,(add.isPending||!partVerified||!Number.isInteger(Number(shortage))||Number(shortage)<1||kind==='Customer'&&!customer.trim())&&styles.disabled]}>
          <AppIcon name="check" size={17} color="#fff"/><Text style={styles.primaryText}>{add.isPending?'Saving…':'Save Shortage'}</Text></Pressable>
      </ScrollView></View>
    </Modal>
    <Modal visible={!!editing} transparent animationType="slide" onRequestClose={()=>setEditing(null)}>
      <View style={styles.modalBackdrop}><ScrollView style={{maxHeight:"90%", width:"100%"}} contentContainerStyle={styles.modalCard} keyboardShouldPersistTaps="handled">
        <View style={styles.modalHead}><Text style={styles.modalTitle}>Edit {editing?.part_no}</Text><Pressable onPress={()=>setEditing(null)}><AppIcon name="x" color="#64748B" size={22}/></Pressable></View>
        <Field label="Physical Shortage Qty" value={editQty} onChangeText={(v)=>setEditQty(v.replace(/[^0-9]/g,''))} keyboardType="number-pad"/>
        <Field label="Remarks" value={editRemark} onChangeText={setEditRemark}/>
        <Pressable disabled={update.isPending} onPress={()=>update.mutate(false)} style={styles.primaryBtn}><Text style={styles.primaryText}>Save Changes</Text></Pressable>
        {editing?.converted_qty===0?<Pressable onPress={()=>Alert.alert('Cancel shortage','Cancel this diary requirement?',[
          {text:'Keep',style:'cancel'},{text:'Cancel requirement',onPress:()=>update.mutate(true)}])}>
          <Text style={styles.cancelText}>Cancel requirement</Text></Pressable>:null}
      </ScrollView></View>
    </Modal>
  </Screen>;
}
function StockPanel({stock,expanded,onToggle}:{stock:DiaryStock;expanded:boolean;onToggle:()=>void}) {
 const date=(value:string|null|undefined)=>value?value.split('-').reverse().join('/'):'No upload';
 return <View>
  <View style={styles.stockGrid}>
   <View style={[styles.stockTile,styles.stockJabalpur]}><Text style={styles.stockTileLabel}>JABALPUR AVAILABLE</Text><Text style={[styles.stockQty,{color:'#194a81'}]}>{stock.jabalpur?stock.jabalpur.qty.toLocaleString('en-IN',{maximumFractionDigits:2}):'—'}</Text><Text style={styles.stockTileMeta}>DBMS · {date(stock.jabalpur?.reportDate)}</Text></View>
   <View style={[styles.stockTile,styles.stockAll]}><Text style={[styles.stockTileLabel,{color:'#17765b'}]}>ALL BRANCHES TOTAL</Text><Text style={[styles.stockQty,{color:'#176a52'}]}>{stock.totalQty.toLocaleString('en-IN',{maximumFractionDigits:2})}</Text><Text style={styles.stockTileMeta}>{stock.branchCount} reporting branches</Text></View>
  </View>
  <View style={styles.stockGrid}>
    <View style={[styles.stockTile,{backgroundColor:'#FFFBEB',borderColor:'#FDE68A'}]}><Text style={[styles.stockTileLabel,{color:'#92400E'}]}>PENDING APPROVAL</Text><Text style={[styles.stockQty,{color:'#92400E'}]}>{Number(stock.pendingQty||0).toLocaleString('en-IN')}</Text></View>
    <View style={[styles.stockTile,{backgroundColor:'#F5F3FF',borderColor:'#DDD6FE'}]}><Text style={[styles.stockTileLabel,{color:'#6D28D9'}]}>IN TRANSIT</Text><Text style={[styles.stockQty,{color:'#6D28D9'}]}>{Number(stock.transitQty||0).toLocaleString('en-IN')}</Text></View>
  </View>
  <Text style={styles.stockFootnote}>Jabalpur pending/transit includes BHL, HL and Parts; pending means awaiting approval.</Text>
  <Pressable style={styles.expandStock} onPress={onToggle}><Text style={styles.expandStockText}>{expanded?'Hide':'View'} branch-wise availability</Text><AppIcon name="chevronDown" size={15} color={navy}/></Pressable>
  {expanded?<View style={styles.branchStockList}>{stock.branches.map(b=><View key={b.branch} style={styles.branchStockRow}><View style={{flex:1}}><Text style={styles.branchName}>{b.branch.replace(/_/g,' ')}</Text><Text style={styles.branchDate}>{date(b.reportDate)}</Text></View><Text style={styles.branchQty}>{b.qty.toLocaleString('en-IN',{maximumFractionDigits:2})}</Text></View>)}</View>:null}
  <Text style={styles.stockFootnote}>Latest DBMS upload for each reporting branch, not a live physical count{stock.datesDiffer?' · Upload dates differ':''}.</Text>
 </View>;
}
function Stat({label,value}:{label:string;value:number}) {return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;}
function Field({label,...props}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder?:string;keyboardType?:'number-pad';autoCapitalize?:'characters'}) {
  return <View><Text style={styles.fieldLabel}>{label}</Text><TextInput {...props} style={styles.field} placeholderTextColor="#94A3B8"/></View>;
}
const styles=StyleSheet.create({
  hero:{backgroundColor:'#103b70',borderRadius:13,flexDirection:'row',alignItems:'center',gap:9,padding:10,marginTop:3,marginBottom:4},
  heroIcon:{backgroundColor:'#285a90',padding:12,borderRadius:13},
  heroKicker:{color:'#bbd7f6',fontSize:9,fontWeight:'900',letterSpacing:1.3},
  heroTitle:{color:'#fff',fontSize:17,fontWeight:'900',marginTop:3},
  heroSubtitle:{color:'#d2e4fa',fontSize:10,marginTop:3},
  modalKicker:{fontSize:10,fontWeight:'900',color:'#3472b2',letterSpacing:1},
  modalSubtitle:{fontSize:11,color:'#64748B',marginTop:3},
  closeIcon:{padding:7,backgroundColor:'#F1F5F9',borderRadius:10},
  partSearchRow:{flexDirection:'row',alignItems:'center',gap:8,borderWidth:1.3,borderColor:'#80a9dc',backgroundColor:'#F8FBFF',borderRadius:12,paddingHorizontal:11,height:48},
  partSearchInput:{flex:1,fontSize:14,fontWeight:'700',color:'#173b64',paddingVertical:6},
  suggestionPanel:{borderWidth:1,borderColor:'#dae6f5',backgroundColor:'#fff',borderRadius:12,marginTop:5,maxHeight:220,overflow:'hidden'},
  suggestionRow:{flexDirection:'row',alignItems:'center',gap:10,padding:11,borderBottomWidth:1,borderBottomColor:'#ecf2f9'},
  suggestionPart:{fontSize:13,fontWeight:'900',color:'#163f74'},
  suggestionDescription:{fontSize:11,color:'#66768a',marginTop:3},
  suggestionInfo:{padding:11,fontSize:11,color:'#64748B'},
  lookupError:{padding:10,fontSize:11,fontWeight:'700',color:'#a92a2a'},
  verifiedPanel:{backgroundColor:'#F6F9FD',borderRadius:13,padding:12,flexDirection:'row',gap:10,alignItems:'flex-start',borderWidth:1,borderColor:'#e1eaf4'},
  verifiedPanelActive:{backgroundColor:'#F4FCF8',borderColor:'#a6ddc2'},
  verifiedIcon:{padding:8,backgroundColor:'#eaf2fb',borderRadius:9},
  verifiedTitle:{fontSize:13,color:'#143c70',fontWeight:'900'},
  verifiedDescription:{fontSize:12,color:'#23364e',fontWeight:'700',marginTop:3},
  verifiedMeta:{fontSize:10.5,color:'#63778a',marginTop:4,lineHeight:15},
  stockWrap:{marginTop:0},
  stockGrid:{flexDirection:'row',gap:9},
  stockTile:{flex:1,padding:9,borderRadius:10,borderWidth:1,minHeight:72},
  stockJabalpur:{backgroundColor:'#edf5ff',borderColor:'#dce9fb'},
  stockAll:{backgroundColor:'#ecfbf5',borderColor:'#c8eddd'},
  stockTileLabel:{fontSize:9,fontWeight:'900',color:'#21578c',letterSpacing:.25},
  stockQty:{fontSize:22,fontWeight:'900',marginTop:3},
  stockTileMeta:{fontSize:9,color:'#667c90',fontWeight:'700',marginTop:1},
  expandStock:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,padding:10},
  expandStockText:{fontSize:11,color:navy,fontWeight:'900'},
  branchStockList:{borderWidth:1,borderColor:'#e0e7ee',borderRadius:11,overflow:'hidden'},
  branchStockRow:{flexDirection:'row',gap:9,alignItems:'center',paddingVertical:8,paddingHorizontal:11,borderBottomWidth:1,borderBottomColor:'#edf2f7'},
  branchName:{fontSize:11,color:'#344961',fontWeight:'800'},
  branchDate:{fontSize:9,color:'#8593a5',marginTop:2},
  branchQty:{fontSize:13,color:'#173d6c',fontWeight:'900'},
  stockFootnote:{fontSize:10,color:'#64748B',lineHeight:14},
  helperNote:{fontSize:10,color:'#64748B',lineHeight:15,backgroundColor:'#F4F7FB',padding:10,borderRadius:9},
  emptyCard:{backgroundColor:'#fff',borderRadius:16,borderWidth:1,borderColor:'#e3eaf1',padding:26,alignItems:'center',gap:7},
  emptyIcon:{padding:13,borderRadius:15,backgroundColor:'#eaf3ff',marginBottom:6},
  emptyTitle:{fontSize:16,fontWeight:'900',color:'#203752'},
  emptyAction:{marginTop:8,padding:12,borderRadius:10,backgroundColor:navy},
  emptyActionText:{color:'#fff',fontSize:12,fontWeight:'900'},

  caption:{fontSize:10,color:'#64748B',marginTop:-6,marginBottom:7},
  muted:{padding:14,color:'#64748B'},stats:{flexDirection:'row',gap:8},
  stat:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#F1F5F9',borderRadius:12,paddingVertical:11},
  statValue:{fontSize:21,color:'#0F172A',fontWeight:'900'},
  statLabel:{fontSize:10,color:'#64748B',fontWeight:'700',marginTop:2},
  tabs:{flexDirection:'row',backgroundColor:'#F1F5F9',padding:4,borderRadius:12,marginTop:6},
  tab:{flex:1,alignItems:'center',paddingVertical:10,borderRadius:9},activeTab:{backgroundColor:'#fff',elevation:2},
  tabText:{fontSize:11,color:'#64748B',fontWeight:'800'},activeTabText:{color:navy},
  search:{borderWidth:1,borderColor:'#E2E8F0',borderRadius:12,minHeight:44,paddingHorizontal:12,fontSize:12,color:'#0F172A',backgroundColor:'#fff'},
  addTop:{flexDirection:'row',alignItems:'center',gap:5,backgroundColor:navy,paddingHorizontal:12,paddingVertical:10,borderRadius:10},
  addTopText:{fontSize:11,fontWeight:'800',color:'#fff'},
  empty:{textAlign:'center',padding:30,fontSize:12,color:'#64748B'},
  error:{padding:12,backgroundColor:'#FEF3C7',color:'#92400E',borderRadius:10,fontSize:12},
  card:{padding:13,backgroundColor:'#fff',borderWidth:1,borderColor:'#E2E8F0',borderRadius:15,gap:9},
  cardHead:{flexDirection:'row',alignItems:'flex-start',gap:9},
  check:{height:22,width:22,marginTop:1,borderRadius:6,borderWidth:1.5,borderColor:'#94A3B8',alignItems:'center',justifyContent:'center'},
  checked:{backgroundColor:navy,borderColor:navy},
  checkMark:{color:'#fff',fontWeight:'900',fontSize:13},partNo:{fontSize:14,fontWeight:'900',color:'#0F172A'},
  description:{fontSize:11,color:'#64748B',marginTop:2},
  kind:{backgroundColor:'#EFF6FF',paddingHorizontal:8,paddingVertical:5,borderRadius:20},
  customerKind:{backgroundColor:'#F5F3FF'},kindText:{fontSize:9,color:navy,fontWeight:'900'},
  meta:{fontSize:11,color:'#64748B'},
  qtyPanel:{flexDirection:'row',gap:6},footer:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingTop:3},
  date:{fontSize:10,color:'#64748B'},status:{fontSize:10,fontWeight:'800',color:'#B45309'},covered:{color:'#15803D'},
  editLink:{fontSize:11,color:navy,fontWeight:'800'},orderRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  qtyLabel:{fontSize:11,fontWeight:'800',color:'#475569'},qtyInput:{width:90,height:39,textAlign:'center',borderRadius:10,borderWidth:1,borderColor:'#BFDBFE',color:navy,fontWeight:'900'},
  convertBar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:'#EDF4FF',borderRadius:12,padding:9},
  selectedLabel:{fontSize:11,color:navy,fontWeight:'900'},convertButton:{backgroundColor:navy,flexDirection:'row',alignItems:'center',gap:6,padding:12,borderRadius:10},
  convertText:{color:'#fff',fontSize:11,fontWeight:'800'},
  modalBackdrop:{flex:1,justifyContent:'center',backgroundColor:'rgba(2,6,23,.65)',padding:14},
  modalCard:{backgroundColor:'#fff',borderRadius:16,padding:13,gap:8,maxHeight:'92%'},
  modalHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,marginBottom:2},
  modalTitle:{fontSize:18,color:'#0F172A',fontWeight:'900',flex:1},
  fieldLabel:{fontSize:11,fontWeight:'800',color:'#475569',marginBottom:4},
  field:{height:43,borderWidth:1,borderColor:'#CBD5E1',borderRadius:10,paddingHorizontal:11,fontSize:12,color:'#0F172A'},
  segment:{flexDirection:'row',gap:7},segmentBtn:{flex:1,padding:10,borderWidth:1,borderColor:'#CBD5E1',borderRadius:10,alignItems:'center'},
  segmentActive:{borderColor:navy,backgroundColor:'#EFF6FF'},
  segmentText:{fontWeight:'800',fontSize:11,color:'#64748B'},segmentTextActive:{color:navy},
  warning:{backgroundColor:'#FFFBEB',borderRadius:8,padding:8,fontSize:11,color:'#92400E'},
  primaryBtn:{minHeight:48,backgroundColor:navy,borderRadius:11,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8},
  primaryText:{color:'#fff',fontWeight:'900',fontSize:12},disabled:{opacity:.5},
  cancelText:{fontSize:11,fontWeight:'700',textAlign:'center',color:'#64748B',padding:7},
});
