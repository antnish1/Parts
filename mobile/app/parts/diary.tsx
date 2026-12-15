import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { AppIcon } from '@/components/AppIcon';
import { useAuth } from '@/auth/AuthProvider';
import { addShortage, diaryToday, editShortage, getDiary, getDiaryEntryBranches, lookupDiaryPart, suggestDiaryParts, makeDraft, storeDiaryDraft, diaryGroup, diaryLabel, type DiaryItem, type DiaryStock } from '@/services/partsDiary';
import type { PartLookup } from '@/services/newOrder';

type Tab = 'Today' | 'Pending' | 'History';
const navy = '#173B72';
export default function PartsDiaryScreen() {
  const { profile, role } = useAuth();
  const allBranches = ['admin','developer','director'].includes(role||'');
  const branch = allBranches ? '' : profile?.branch || '';
  const client = useQueryClient();
  const allowed=['branch','manager','admin','developer','viewer','director','super'].includes(role||'');
  const canAdd=allowed && !!profile?.isActive;
  const [addBranch,setAddBranch]=useState('');
  const [branchChoicesOpen,setBranchChoicesOpen]=useState(false);
  const entryBranch=allBranches?addBranch:profile?.branch||'';
  const branchesQuery=useQuery({queryKey:['diary-branch-options'],queryFn:getDiaryEntryBranches,enabled:allBranches&&canAdd,staleTime:120000,retry:1});
  function openAdd(){
    if(!canAdd)return;
    setAddBranch(!allBranches ? (profile?.branch||'') :
      (profile?.branch && !['ALL_BRANCHES','UNASSIGNED'].includes(profile.branch.toUpperCase()) ? profile.branch : ''));
    setBranchChoicesOpen(false);setNotesExpanded(false);setStockExpanded(false);setAddOpen(true);
  }
  const canMaintain=(item:DiaryItem)=>item.created_by===profile?.id || role==='developer' || role==='admin' ||
    (role==='manager'&&diaryGroup(item.branch)===diaryGroup(branch));
  const canConvert=(item:DiaryItem)=>['branch','manager','admin','developer'].includes(role||'') &&
    (['admin','developer'].includes(role||'') || diaryGroup(item.branch)===diaryGroup(branch));
  const query = useQuery({ queryKey: ['mobile-diary', branch], queryFn: () => getDiary(branch), enabled: allowed && (allBranches || !!branch), refetchInterval: 30000 });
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
  const partDetailQuery=useQuery({queryKey:['diary-part-detail',chosenPart,entryBranch],queryFn:()=>lookupDiaryPart(chosenPart,entryBranch),enabled:addOpen&&!!chosenPart,staleTime:30000,retry:1});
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
  const [notesExpanded,setNotesExpanded]=useState(false);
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
    mutationFn:()=>addShortage({ branch:entryBranch, profileId: profile!.id, partNo:part, requirementFor:kind,
      qty:Number(shortage), customer, machine, remarks }),
    onSuccess:()=>{ setAddOpen(false);setPart('');setChosenPart('');setShortage('1');setCustomer('');setMachine('');setRemarks('');setNotesExpanded(false);setTab('Today');void invalidate();Alert.alert('Shortage saved','The part was recorded in the shared diary for '+diaryLabel(entryBranch)+'.'); },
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
      const draft=makeDraft(orderBranch,items,Object.fromEntries(items.map((item)=>[item.id,orderQty[item.id]||String(item.unresolved_qty)])));
      storeDiaryDraft(draft);
      router.push({ pathname:'/orders/new',params:{fromDiary:'1'} });
    } catch(error) {
      Alert.alert('Review selected parts',error instanceof Error?error.message:'Unable to prepare order.');
    }
  }
  if(!allowed) return <Screen title="Parts Diary"><Text style={styles.muted}>You do not have access to the shared diary.</Text></Screen>;
  return <Screen brandHeader title="Daily Parts Diary" right={canAdd?<Pressable accessibilityRole="button" accessibilityLabel="Add new diary shortage" style={styles.addTop} onPress={openAdd}><AppIcon name="package" color="#fff" size={16}/><Text style={styles.addTopText}>Add</Text></Pressable>:undefined}>
    <View style={styles.hero}>
      <View style={styles.heroIcon}><AppIcon name="clipboardCheck" size={17} color="#D7E9FF"/></View>
      <View style={{flex:1}}><Text style={styles.heroTitle}>Parts Diary</Text><Text style={styles.heroSubtitle}>Shared branch shortage register</Text></View>
      {canAdd?<Pressable accessibilityRole="button" accessibilityLabel="Add new shortage" onPress={openAdd} style={styles.heroNewBtn}><AppIcon name="package" size={16} color="#0B4073"/><Text style={styles.heroNewText}>New</Text></Pressable>:null}
    </View>
    <Text style={styles.caption}>{branch?diaryLabel(branch):'All branches'}  ·  Shared diary  ·  {today.split('-').reverse().join('/')}</Text>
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
      visible.length===0?<View style={styles.emptyCard}><View style={styles.emptyIcon}><AppIcon name="clipboardCheck" size={26} color={navy}/></View><Text style={styles.emptyTitle}>{tab==='Today'?'Diary ready for entries':tab==='Pending'?'No outstanding shortages':'No matching diary records'}</Text><Text style={styles.empty}>Record parts as they become short. All authorized users in your branch share this register.</Text>{canAdd&&tab==='Today'?<Pressable style={styles.emptyAction} onPress={openAdd}><Text style={styles.emptyActionText}>+ Record first shortage</Text></Pressable>:null}</View>:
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
            <View style={{flex:1}}><Text style={styles.partNo}>{item.part_no}</Text><Text style={styles.description}>{item.description}</Text><Text style={styles.entryCreator}>Entered by {item.entered_by_name||'Unknown user'}</Text></View>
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

    <Modal visible={addOpen} transparent animationType="fade" onRequestClose={()=>{if(!add.isPending)setAddOpen(false);}}>
      <View style={styles.modalBackdrop}>
       <View style={styles.entryDialog}>
        <View style={styles.entryHead}>
         <View style={styles.entryHeadText}><Text style={styles.entryTitle}>Add Shortage</Text><Text style={styles.entryBranch} numberOfLines={1}>{entryBranch?diaryLabel(entryBranch):'Choose branch'}</Text></View>
         <Pressable accessibilityRole="button" accessibilityLabel="Close Add Shortage" onPress={()=>setAddOpen(false)} disabled={add.isPending} style={styles.entryClose}><AppIcon name="x" color="#FFFFFF" size={19}/></Pressable>
        </View>
        <ScrollView style={styles.entryScroll} contentContainerStyle={styles.entryBody} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
         {allBranches?<View style={styles.branchForm}>
           <Text style={styles.fieldLabel}>ENTRY BRANCH *</Text>
           <Pressable accessibilityRole="button" accessibilityLabel="Choose entry branch" onPress={()=>setBranchChoicesOpen(v=>!v)} style={styles.branchButton}><Text style={styles.branchValue} numberOfLines={1}>{entryBranch?entryBranch.replace(/_/g,' '):'Select a branch'}</Text><AppIcon name="chevronDown" size={15} color="#164D80"/></Pressable>
           {branchChoicesOpen?<ScrollView nestedScrollEnabled style={{maxHeight:164}} keyboardShouldPersistTaps="handled"><View style={styles.branchOptions}>
            {branchesQuery.isLoading?<ActivityIndicator color={navy} style={{padding:10}}/>:branchesQuery.isError?<Text style={styles.lookupError}>Could not load branches. Retry.</Text>:(branchesQuery.data||[]).map(name=><Pressable key={name} onPress={()=>{setAddBranch(name);setBranchChoicesOpen(false);setChosenPart('');}} style={[styles.branchChip,addBranch===name&&styles.branchChipSelected]}><Text style={[styles.branchChipText,addBranch===name&&styles.branchChipTextSelected]}>{name.replace(/_/g,' ')}</Text></Pressable>)}
           </View></ScrollView>:null}
         </View>:null}
         <View>
          <Text style={styles.fieldLabel}>PART NUMBER *</Text>
          <View style={styles.partSearchRow}><AppIcon name="search" size={16} color="#376B9F"/><TextInput value={part} onChangeText={changePart} autoCapitalize="characters" autoCorrect={false} placeholder="Search part number" placeholderTextColor="#94A3B8" style={styles.partSearchInput}/>{part?<Pressable accessibilityLabel="Clear part number" onPress={()=>changePart('')}><AppIcon name="x" size={16} color="#69839F"/></Pressable>:null}</View>
          {listOpen&&part.trim().length>=2&&!partVerified?<View style={styles.suggestionPanel}>
           {suggestionQuery.isFetching?<Text style={styles.suggestionInfo}>Searching Part Master…</Text>:suggestionQuery.isError?<Text style={styles.lookupError}>Part lookup unavailable. Retry.</Text>:suggestions.length===0?<Text style={styles.suggestionInfo}>No matching part found</Text>:suggestions.map(p=><Pressable key={p.part_no} onPress={()=>chooseSuggestion(p)} style={styles.suggestionRow}><View style={{flex:1}}><Text style={styles.suggestionPart}>{p.part_no}</Text><Text style={styles.suggestionDescription} numberOfLines={1}>{p.description||'No description'}</Text></View><AppIcon name="chevronRight" size={16} color={navy}/></Pressable>)}
          </View>:null}
         </View>
         {partVerified?<View style={styles.entryVerified}>
          <View style={styles.entryVerifiedIcon}><AppIcon name="check" size={16} color="#0F9367"/></View>
          <View style={{flex:1}}><Text style={styles.entryVerifiedTitle} numberOfLines={1}>{confirmedPart?.description||'Part verified'} <Text style={styles.entryVerifiedTag}>  Verified</Text></Text><Text style={styles.entryVerifiedMeta} numberOfLines={1}>{confirmedPart?.part_no} · DNP ₹{Number(confirmedPart?.dnp||0).toLocaleString('en-IN')} · {confirmedPart?.cat1||confirmedPart?.cat2||'Part Master'}</Text></View>
         </View>:partDetailQuery.isError?<Text style={styles.lookupError}>Part lookup failed. Please choose the part again.</Text>:null}
         {partVerified?(partDetailQuery.isFetching?<ActivityIndicator color={navy}/>:partDetailQuery.data?.stock?<StockPanel stock={partDetailQuery.data.stock} expanded={stockExpanded} onToggle={()=>setStockExpanded(v=>!v)} compact/>:<Text style={styles.suggestionInfo}>Stock report unavailable.</Text>):null}
         {duplicates.length>0?<View style={styles.entryDuplicate}><AppIcon name="alert" size={15} color="#95620D"/><Text style={styles.entryDuplicateText}><Text style={{fontWeight:'900'}}>{duplicates.length} open shortage(s)</Text> already exist. Add only if this is another requirement.</Text></View>:null}
         <View style={styles.compactFormRow}>
          <View style={{flex:1.35}}><Text style={styles.fieldLabel}>REQUIREMENT FOR</Text><View style={styles.entrySegment}>
           {(['Stock','Customer'] as const).map(value=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:kind===value}} onPress={()=>setKind(value)} style={[styles.entrySegmentBtn,kind===value&&styles.entrySegmentActive]}><Text style={[styles.entrySegmentText,kind===value&&styles.entrySegmentTextActive]}>{value.toUpperCase()}</Text></Pressable>)}
          </View></View>
          <View style={{flex:1}}><Text style={styles.fieldLabel}>SHORTAGE QTY *</Text><View style={styles.entryQty}>
           <Pressable accessibilityLabel="Decrease quantity" disabled={Number(shortage)<=1} onPress={()=>setShortage(String(Math.max(1,Number(shortage||1)-1)))} style={styles.entryQtyStep}><Text style={styles.entryQtyStepText}>−</Text></Pressable>
           <TextInput accessibilityLabel="Physical shortage quantity" value={shortage} onChangeText={v=>setShortage(v.replace(/[^0-9]/g,''))} keyboardType="number-pad" style={styles.entryQtyInput}/>
           <Pressable accessibilityLabel="Increase quantity" onPress={()=>setShortage(String(Math.max(0,Number(shortage)||0)+1))} style={styles.entryQtyStep}><Text style={styles.entryQtyStepText}>+</Text></Pressable>
          </View></View>
         </View>
         {kind==='Customer'?<View style={styles.compactFormRow}><View style={{flex:1}}><Field label="Customer Name *" value={customer} onChangeText={setCustomer} placeholder="Customer name"/></View><View style={{flex:1}}><Field label="Machine Number" value={machine} onChangeText={setMachine} autoCapitalize="characters" placeholder="Optional"/></View></View>:null}
         <View>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:notesExpanded||!!remarks}} onPress={()=>setNotesExpanded(v=>!v)} style={styles.entryNotesToggle}><AppIcon name="pencil" size={14} color="#53779A"/><Text style={styles.entryNotesText}>{remarks?'Edit remarks':'Add remarks (optional)'}</Text><AppIcon name="chevronDown" size={13} color="#53779A"/></Pressable>
          {notesExpanded||!!remarks?<TextInput style={styles.entryRemarks} value={remarks} onChangeText={setRemarks} multiline placeholder="Shortage reason or notes" placeholderTextColor="#94A3B8"/>:null}
         </View>
        </ScrollView>
        <View style={styles.entryFooter}>
         <Pressable accessibilityRole="button" disabled={add.isPending} onPress={()=>setAddOpen(false)} style={styles.entryCancel}><Text style={styles.entryCancelText}>Cancel</Text></Pressable>
         <Pressable accessibilityRole="button" disabled={add.isPending||!entryBranch||['ALL_BRANCHES','UNASSIGNED'].includes(entryBranch.toUpperCase())||!partVerified||!Number.isInteger(Number(shortage))||Number(shortage)<1||kind==='Customer'&&!customer.trim()} onPress={()=>add.mutate()} style={[styles.entrySave,(add.isPending||!entryBranch||['ALL_BRANCHES','UNASSIGNED'].includes(entryBranch.toUpperCase())||!partVerified||!Number.isInteger(Number(shortage))||Number(shortage)<1||kind==='Customer'&&!customer.trim())&&styles.disabled]}>
           <AppIcon name="check" size={16} color="#FFFFFF"/><Text style={styles.entrySaveText}>{add.isPending?'Saving…':'Save Shortage'}</Text>
         </Pressable>
        </View>
       </View>
      </View>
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
function StockPanel({stock,expanded,onToggle,compact=false}:{stock:DiaryStock;expanded:boolean;onToggle:()=>void;compact?:boolean}) {
 const date=(value:string|null|undefined)=>value?value.split('-').reverse().join('/'):'No upload';
 if(compact) {
  const tiles=[
   {label:'JP Parts',value:stock.jabalpur?stock.jabalpur.qty.toLocaleString('en-IN'):'—',tone:'blue'},
   {label:'All Stock',value:stock.totalQty.toLocaleString('en-IN'),tone:'mint'},
   {label:'Pending',value:Number(stock.pendingQty||0).toLocaleString('en-IN'),tone:'amber'},
   {label:'Transit',value:Number(stock.transitQty||0).toLocaleString('en-IN'),tone:'violet'},
  ] as const;
  return <View style={styles.miniStockWrap}>
   <View style={styles.miniStockRow}>{tiles.map(tile=><View key={tile.label} style={[styles.miniStockTile,tile.tone==='blue'?styles.miniBlue:tile.tone==='mint'?styles.miniMint:tile.tone==='amber'?styles.miniAmber:styles.miniViolet]}>
    <Text style={styles.miniStockLabel} numberOfLines={1}>{tile.label}</Text><Text style={styles.miniStockValue}>{tile.value}</Text>
   </View>)}</View>
   <View style={styles.miniStockMeta}>
    <Text style={styles.miniStockDate}>Stock {date(stock.jabalpur?.reportDate)} · DBMS</Text>
    <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={onToggle} style={styles.miniExpand}><Text style={styles.miniExpandText}>Branch details</Text><AppIcon name="chevronDown" size={13} color="#205A90"/></Pressable>
   </View>
   {expanded?<View style={styles.miniDetail}>
    <Text style={styles.miniDetailTitle}>Uploaded stock</Text>
    {stock.branches.map(row=><View style={styles.miniDetailRow} key={row.branch}><Text style={styles.miniDetailLabel}>{row.branch.replace(/_/g,' ')} · {date(row.reportDate)}</Text><Text style={styles.miniDetailQty}>{row.qty.toLocaleString('en-IN')}</Text></View>)}
    <Text style={styles.miniDetailTitle}>Pending / Transit</Text>
    {(stock.pipelineBranches||[]).map(row=><View style={styles.miniDetailRow} key={row.branch}><Text style={styles.miniDetailLabel}>{row.branch.replace(/_/g,' ')}</Text><Text style={styles.miniDetailQty}>{row.pendingQty} / {row.transitQty}</Text></View>)}
    <Text style={styles.miniDisclaimer}>Uploaded stock is not a live count. Pending and transit use existing Parts Connect rules for BHL, HL, Parts and Warranty.</Text>
   </View>:null}
  </View>;
 }
 return <View>
  <View style={styles.stockGrid}>
   <View style={[styles.stockTile,styles.stockJabalpur]}><Text style={styles.stockTileLabel}>JABALPUR AVAILABLE</Text><Text style={[styles.stockQty,{color:'#194a81'}]}>{stock.jabalpur?stock.jabalpur.qty.toLocaleString('en-IN',{maximumFractionDigits:2}):'—'}</Text><Text style={styles.stockTileMeta}>DBMS · {date(stock.jabalpur?.reportDate)}</Text></View>
   <View style={[styles.stockTile,styles.stockAll]}><Text style={[styles.stockTileLabel,{color:'#17765b'}]}>ALL BRANCHES TOTAL</Text><Text style={[styles.stockQty,{color:'#176a52'}]}>{stock.totalQty.toLocaleString('en-IN',{maximumFractionDigits:2})}</Text><Text style={styles.stockTileMeta}>{stock.branchCount} reporting branches</Text></View>
  </View>
  <View style={styles.stockGrid}>
    <View style={[styles.stockTile,{backgroundColor:'#FFFBEB',borderColor:'#FDE68A'}]}><Text style={[styles.stockTileLabel,{color:'#92400E'}]}>PENDING APPROVAL</Text><Text style={[styles.stockQty,{color:'#92400E'}]}>{Number(stock.pendingQty||0).toLocaleString('en-IN')}</Text></View>
    <View style={[styles.stockTile,{backgroundColor:'#F5F3FF',borderColor:'#DDD6FE'}]}><Text style={[styles.stockTileLabel,{color:'#6D28D9'}]}>IN TRANSIT</Text><Text style={[styles.stockQty,{color:'#6D28D9'}]}>{Number(stock.transitQty||0).toLocaleString('en-IN')}</Text></View>
  </View>
  
  <Pressable style={styles.expandStock} onPress={onToggle}><Text style={styles.expandStockText}>{expanded?'Hide':'View'} branch-wise availability</Text><AppIcon name="chevronDown" size={15} color={navy}/></Pressable>
  {expanded?<View style={styles.branchStockList}>{stock.branches.map(b=><View key={b.branch} style={styles.branchStockRow}><View style={{flex:1}}><Text style={styles.branchName}>{b.branch.replace(/_/g,' ')}</Text><Text style={styles.branchDate}>{date(b.reportDate)}</Text></View><Text style={styles.branchQty}>{b.qty.toLocaleString('en-IN',{maximumFractionDigits:2})}</Text></View>)}</View>:null}
  <Text style={styles.stockFootnote}>Uploaded stock · Pending = approval queue · Transit follows dispatch rules{stock.datesDiffer?' · Upload dates differ':''}.</Text>
 </View>;
}
function Stat({label,value}:{label:string;value:number}) {return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;}
function Field({label,...props}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder?:string;keyboardType?:'number-pad';autoCapitalize?:'characters'}) {
  return <View><Text style={styles.fieldLabel}>{label}</Text><TextInput {...props} style={styles.field} placeholderTextColor="#94A3B8"/></View>;
}
const styles=StyleSheet.create({

  entryDialog:{width:'100%',maxWidth:520,maxHeight:'91%',backgroundColor:'#FFFFFF',borderRadius:17,overflow:'hidden',elevation:12},
  entryHead:{minHeight:50,backgroundColor:'#113D70',paddingHorizontal:13,paddingVertical:9,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  entryHeadText:{flexDirection:'row',alignItems:'center',gap:9,flex:1},
  entryTitle:{fontSize:16,fontWeight:'900',color:'#FFFFFF'},
  entryBranch:{flexShrink:1,color:'#D8ECFB',fontSize:10,fontWeight:'800',paddingHorizontal:7,paddingVertical:4,backgroundColor:'#255788',borderRadius:7,overflow:'hidden'},
  entryClose:{padding:7,backgroundColor:'#275784',borderRadius:9},
  entryScroll:{flexGrow:0},
  entryBody:{gap:9,padding:12,backgroundColor:'#FFFFFF'},
  entryVerified:{flexDirection:'row',alignItems:'center',gap:7,minHeight:43,borderRadius:10,borderWidth:1,borderColor:'#BDE9D8',backgroundColor:'#F4FCF9',padding:7},
  entryVerifiedIcon:{height:27,width:27,borderRadius:8,alignItems:'center',justifyContent:'center',backgroundColor:'#D8F8EB'},
  entryVerifiedTitle:{color:'#163B5D',fontSize:12,fontWeight:'900'},
  entryVerifiedTag:{color:'#078962',fontWeight:'800',fontSize:10},
  entryVerifiedMeta:{fontSize:10,color:'#5A768B',marginTop:2},
  miniStockWrap:{gap:5},
  miniStockRow:{flexDirection:'row',flexWrap:'nowrap',gap:5},
  miniStockTile:{flex:1,justifyContent:'space-between',paddingHorizontal:6,paddingVertical:7,borderRadius:10,borderWidth:1,minHeight:55},
  miniBlue:{backgroundColor:'#ECF5FF',borderColor:'#D9E9FC'},
  miniMint:{backgroundColor:'#EAF9F3',borderColor:'#D5F0E4'},
  miniAmber:{backgroundColor:'#FFF5E5',borderColor:'#FFE5B2'},
  miniViolet:{backgroundColor:'#F3EFFE',borderColor:'#E6DCFA'},
  miniStockLabel:{color:'#385873',fontSize:9,fontWeight:'800'},
  miniStockValue:{fontSize:19,color:'#173D70',fontWeight:'900'},
  miniStockMeta:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,marginTop:1},
  miniStockDate:{color:'#6D8397',fontSize:9},
  miniExpand:{flexDirection:'row',alignItems:'center',gap:5,paddingVertical:2},
  miniExpandText:{fontSize:10,color:'#205A90',fontWeight:'900'},
  miniDetail:{backgroundColor:'#F7FBFF',borderWidth:1,borderColor:'#D7E6F3',borderRadius:9,padding:8,gap:5},
  miniDetailTitle:{fontWeight:'900',fontSize:10,color:'#245D8E',marginTop:3},
  miniDetailRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,borderBottomWidth:1,borderBottomColor:'#E5F0FA',paddingBottom:4},
  miniDetailLabel:{fontSize:9,color:'#47647F',flex:1},
  miniDetailQty:{fontSize:10,fontWeight:'900',color:'#173D70'},
  miniDisclaimer:{fontSize:9,lineHeight:13,color:'#678299'},
  entryDuplicate:{flexDirection:'row',alignItems:'flex-start',gap:6,padding:8,borderRadius:9,backgroundColor:'#FFF8E7',borderWidth:1,borderColor:'#F3DEB5'},
  entryDuplicateText:{flex:1,fontSize:10,lineHeight:14,color:'#83571B'},
  entrySegment:{flexDirection:'row',gap:2,padding:3,height:38,backgroundColor:'#EAF1F9',borderRadius:9},
  entrySegmentBtn:{flex:1,alignItems:'center',justifyContent:'center',borderRadius:7},
  entrySegmentActive:{backgroundColor:'#164677'},
  entrySegmentText:{fontSize:10,fontWeight:'900',color:'#56728E'},
  entrySegmentTextActive:{color:'#FFFFFF'},
  entryQty:{height:38,borderRadius:9,borderWidth:1,borderColor:'#C9D9E9',flexDirection:'row',alignItems:'center',padding:3,gap:2},
  entryQtyStep:{height:30,width:27,backgroundColor:'#EAF3FC',alignItems:'center',justifyContent:'center',borderRadius:7},
  entryQtyStepText:{fontSize:17,color:'#1E5D91',fontWeight:'800'},
  entryQtyInput:{flex:1,minWidth:28,color:'#163D67',fontSize:13,fontWeight:'900',textAlign:'center',padding:0},
  entryNotesToggle:{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:5},
  entryNotesText:{fontSize:11,fontWeight:'800',color:'#53779A',flex:1},
  entryRemarks:{borderRadius:9,borderColor:'#CEDDEA',borderWidth:1,padding:9,minHeight:60,maxHeight:120,textAlignVertical:'top',fontSize:12,color:'#163D67'},
  entryFooter:{minHeight:58,backgroundColor:'#F7FAFC',borderTopWidth:1,borderTopColor:'#E1EDF6',paddingHorizontal:12,paddingVertical:9,flexDirection:'row',justifyContent:'flex-end',alignItems:'center',gap:8},
  entryCancel:{minHeight:39,paddingHorizontal:15,justifyContent:'center',alignItems:'center',borderWidth:1,borderColor:'#CADBEA',borderRadius:9,backgroundColor:'#FFFFFF'},
  entryCancelText:{fontSize:12,fontWeight:'800',color:'#245C85'},
  entrySave:{minHeight:39,paddingHorizontal:15,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7,borderRadius:9,backgroundColor:'#163E72'},
  entrySaveText:{fontSize:12,fontWeight:'900',color:'#FFFFFF'},

  heroNewBtn:{backgroundColor:'#E7F6FF',borderRadius:9,paddingHorizontal:12,minHeight:35,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},
  heroNewText:{color:'#0B4073',fontSize:12,fontWeight:'900'},
  branchForm:{gap:4},
  branchButton:{height:37,borderColor:'#BDD5E9',borderWidth:1,borderRadius:8,paddingHorizontal:11,flexDirection:'row',justifyContent:'space-between',alignItems:'center',backgroundColor:'#F5FAFF'},
  branchValue:{fontSize:12,fontWeight:'800',color:'#164D80'},
  branchOptions:{flexDirection:'row',flexWrap:'wrap',gap:5,maxHeight:210,overflow:'hidden',paddingVertical:5},
  branchChip:{borderWidth:1,borderColor:'#D2DFEB',borderRadius:8,backgroundColor:'#F7FAFF',paddingHorizontal:9,paddingVertical:7},
  branchChipSelected:{backgroundColor:'#173B72',borderColor:'#173B72'},
  branchChipText:{color:'#355875',fontWeight:'800',fontSize:10},
  branchChipTextSelected:{color:'#FFFFFF'},
  branchHint:{fontSize:10,fontWeight:'700',color:'#52759B',marginBottom:1},
  hero:{backgroundColor:'#103b70',borderRadius:10,flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:10,paddingVertical:6,marginTop:2,marginBottom:2},
  heroIcon:{backgroundColor:'#285a90',padding:6,borderRadius:8},
  heroKicker:{color:'#bbd7f6',fontSize:9,fontWeight:'900',letterSpacing:1.3},
  heroTitle:{color:'#fff',fontSize:13,fontWeight:'900'},
  heroSubtitle:{color:'#d2e4fa',fontSize:9,marginTop:1},
  modalKicker:{fontSize:9,fontWeight:'900',color:'#3472b2',letterSpacing:.7},
  modalSubtitle:{fontSize:11,color:'#64748B',marginTop:3},
  closeIcon:{padding:7,backgroundColor:'#F1F5F9',borderRadius:10},
  partSearchRow:{flexDirection:'row',alignItems:'center',gap:7,borderWidth:1,borderColor:'#80a9dc',backgroundColor:'#F8FBFF',borderRadius:9,paddingHorizontal:10,height:38},
  partSearchInput:{flex:1,fontSize:14,fontWeight:'700',color:'#173b64',paddingVertical:6},
  suggestionPanel:{borderWidth:1,borderColor:'#dae6f5',backgroundColor:'#fff',borderRadius:9,marginTop:3,maxHeight:150,overflow:'hidden'},
  suggestionRow:{flexDirection:'row',alignItems:'center',gap:8,padding:7,borderBottomWidth:1,borderBottomColor:'#ecf2f9'},
  suggestionPart:{fontSize:13,fontWeight:'900',color:'#163f74'},
  suggestionDescription:{fontSize:11,color:'#66768a',marginTop:3},
  suggestionInfo:{padding:11,fontSize:11,color:'#64748B'},
  lookupError:{padding:10,fontSize:11,fontWeight:'700',color:'#a92a2a'},
  verifiedPanel:{backgroundColor:'#F6F9FD',borderRadius:9,padding:7,flexDirection:'row',gap:7,alignItems:'flex-start',borderWidth:1,borderColor:'#e1eaf4'},
  verifiedPanelActive:{backgroundColor:'#F4FCF8',borderColor:'#a6ddc2'},
  verifiedIcon:{padding:5,backgroundColor:'#eaf2fb',borderRadius:7},
  verifiedTitle:{fontSize:13,color:'#143c70',fontWeight:'900'},
  verifiedDescription:{fontSize:12,color:'#23364e',fontWeight:'700',marginTop:3},
  verifiedMeta:{fontSize:10,color:'#63778a',marginTop:1,lineHeight:13},
  stockWrap:{marginTop:0},
  stockGrid:{flexDirection:'row',gap:5},
  stockTile:{flex:1,paddingHorizontal:8,paddingVertical:5,borderRadius:8,borderWidth:1,minHeight:53},
  stockJabalpur:{backgroundColor:'#edf5ff',borderColor:'#dce9fb'},
  stockAll:{backgroundColor:'#ecfbf5',borderColor:'#c8eddd'},
  stockTileLabel:{fontSize:8,fontWeight:'900',color:'#21578c',letterSpacing:.1},
  stockQty:{fontSize:18,fontWeight:'900',marginTop:1},
  stockTileMeta:{fontSize:8,color:'#667c90',fontWeight:'700',marginTop:0},
  expandStock:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,padding:4},
  expandStockText:{fontSize:11,color:navy,fontWeight:'900'},
  branchStockList:{borderWidth:1,borderColor:'#e0e7ee',borderRadius:11,overflow:'hidden'},
  branchStockRow:{flexDirection:'row',gap:9,alignItems:'center',paddingVertical:8,paddingHorizontal:11,borderBottomWidth:1,borderBottomColor:'#edf2f7'},
  branchName:{fontSize:11,color:'#344961',fontWeight:'800'},
  branchDate:{fontSize:9,color:'#8593a5',marginTop:2},
  branchQty:{fontSize:13,color:'#173d6c',fontWeight:'900'},
  stockFootnote:{fontSize:9,color:'#64748B',lineHeight:12},
  helperNote:{fontSize:10,color:'#64748B',lineHeight:15,backgroundColor:'#F4F7FB',padding:10,borderRadius:9},
  emptyCard:{backgroundColor:'#fff',borderRadius:11,borderWidth:1,borderColor:'#e3eaf1',padding:12,alignItems:'center',gap:3},
  emptyIcon:{padding:7,borderRadius:9,backgroundColor:'#eaf3ff',marginBottom:1},
  emptyTitle:{fontSize:16,fontWeight:'900',color:'#203752'},
  emptyAction:{marginTop:8,padding:12,borderRadius:10,backgroundColor:navy},
  emptyActionText:{color:'#fff',fontSize:12,fontWeight:'900'},

  caption:{fontSize:9,color:'#64748B',marginTop:0,marginBottom:3},
  muted:{padding:12,color:'#64748B'},stats:{flexDirection:'row',gap:5},
  stat:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#F1F5F9',borderRadius:8,paddingVertical:5},
  statValue:{fontSize:16,color:'#0F172A',fontWeight:'900'},
  statLabel:{fontSize:9,color:'#64748B',fontWeight:'700',marginTop:0},
  tabs:{flexDirection:'row',backgroundColor:'#F1F5F9',padding:2,borderRadius:8,marginTop:3},
  tab:{flex:1,alignItems:'center',paddingVertical:6,borderRadius:6},activeTab:{backgroundColor:'#fff',elevation:2},
  tabText:{fontSize:11,color:'#64748B',fontWeight:'800'},activeTabText:{color:navy},
  search:{borderWidth:1,borderColor:'#E2E8F0',borderRadius:8,height:35,paddingHorizontal:10,fontSize:11,color:'#0F172A',backgroundColor:'#fff'},
  addTop:{flexDirection:'row',alignItems:'center',gap:4,backgroundColor:navy,paddingHorizontal:10,paddingVertical:6,borderRadius:8},
  addTopText:{fontSize:11,fontWeight:'800',color:'#fff'},
  empty:{textAlign:'center',padding:7,fontSize:11,color:'#64748B'},
  error:{padding:12,backgroundColor:'#FEF3C7',color:'#92400E',borderRadius:10,fontSize:12},
  card:{padding:8,backgroundColor:'#fff',borderWidth:1,borderColor:'#E2E8F0',borderRadius:10,gap:4},
  cardHead:{flexDirection:'row',alignItems:'flex-start',gap:9},
  check:{height:22,width:22,marginTop:1,borderRadius:6,borderWidth:1.5,borderColor:'#94A3B8',alignItems:'center',justifyContent:'center'},
  checked:{backgroundColor:navy,borderColor:navy},
  checkMark:{color:'#fff',fontWeight:'900',fontSize:13},partNo:{fontSize:14,fontWeight:'900',color:'#0F172A'},
  description:{fontSize:11,color:'#64748B',marginTop:2},
  entryCreator:{fontSize:9,fontWeight:'700',color:'#4777A4',marginTop:2},
  kind:{backgroundColor:'#EFF6FF',paddingHorizontal:6,paddingVertical:3,borderRadius:10},
  customerKind:{backgroundColor:'#F5F3FF'},kindText:{fontSize:9,color:navy,fontWeight:'900'},
  meta:{fontSize:11,color:'#64748B'},
  qtyPanel:{flexDirection:'row',gap:4},footer:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingTop:1},
  date:{fontSize:10,color:'#64748B'},status:{fontSize:10,fontWeight:'800',color:'#B45309'},covered:{color:'#15803D'},
  editLink:{fontSize:11,color:navy,fontWeight:'800'},orderRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  qtyLabel:{fontSize:11,fontWeight:'800',color:'#475569'},qtyInput:{width:90,height:39,textAlign:'center',borderRadius:10,borderWidth:1,borderColor:'#BFDBFE',color:navy,fontWeight:'900'},
  convertBar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:'#EDF4FF',borderRadius:12,padding:9},
  selectedLabel:{fontSize:11,color:navy,fontWeight:'900'},convertButton:{backgroundColor:navy,flexDirection:'row',alignItems:'center',gap:6,padding:12,borderRadius:10},
  convertText:{color:'#fff',fontSize:11,fontWeight:'800'},
  modalBackdrop:{flex:1,justifyContent:'center',backgroundColor:'rgba(2,6,23,.65)',padding:14},
  modalCard:{backgroundColor:'#fff',borderRadius:12,padding:10,gap:5,maxHeight:'92%'}, 
  compactFormRow:{flexDirection:'row',alignItems:'flex-end',gap:7},
  modalHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,marginBottom:2},
  modalTitle:{fontSize:15,color:'#0F172A',fontWeight:'900',flex:1},
  fieldLabel:{fontSize:10,fontWeight:'800',color:'#475569',marginBottom:2},
  field:{height:36,borderWidth:1,borderColor:'#CBD5E1',borderRadius:8,paddingHorizontal:9,fontSize:12,color:'#0F172A'},
  segment:{flexDirection:'row',gap:5},segmentBtn:{flex:1,padding:6,borderWidth:1,borderColor:'#CBD5E1',borderRadius:8,alignItems:'center'},
  segmentActive:{borderColor:navy,backgroundColor:'#EFF6FF'},
  segmentText:{fontWeight:'800',fontSize:11,color:'#64748B'},segmentTextActive:{color:navy},
  warning:{backgroundColor:'#FFFBEB',borderRadius:8,padding:8,fontSize:11,color:'#92400E'},
  primaryBtn:{minHeight:40,backgroundColor:navy,borderRadius:8,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:6},
  primaryText:{color:'#fff',fontWeight:'900',fontSize:12},disabled:{opacity:.5},
  cancelText:{fontSize:11,fontWeight:'700',textAlign:'center',color:'#64748B',padding:7},
});
