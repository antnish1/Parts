import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { AppIcon } from '@/components/AppIcon';
import { useAuth } from '@/auth/AuthProvider';
import { addShortage, diaryToday, editShortage, getDiary, makeDraft, storeDiaryDraft, type DiaryItem } from '@/services/partsDiary';

type Tab = 'Today' | 'Pending' | 'History';
const navy = '#173B72';
export default function PartsDiaryScreen() {
  const { profile, role } = useAuth();
  const branch = profile?.branch || '';
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['mobile-diary', branch], queryFn: () => getDiary(branch), enabled: role==='branch' && !!branch, refetchInterval: 30000 });
  const [tab,setTab] = useState<Tab>('Today');
  const [search,setSearch] = useState('');
  const [addOpen,setAddOpen] = useState(false);
  const [part,setPart] = useState('');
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
    if (tab==='Today' && item.entry_date!==today) return false;
    if (tab==='Pending' && (item.cancelled_at || item.unresolved_qty<=0)) return false;
    const s=search.trim().toLowerCase();
    return !s || [item.part_no,item.description,item.customer_name,item.machine_no,item.remarks]
      .some((value)=>String(value||'').toLowerCase().includes(s));
  }),[rows,tab,today,search]);
  const selection=pending.filter((item)=>selected[item.id]);
  const invalidate=()=>client.invalidateQueries({queryKey:['mobile-diary',branch]});
  const add=useMutation({
    mutationFn:()=>addShortage({ branch, profileId: profile!.id, partNo:part, requirementFor:kind,
      qty:Number(shortage), customer, machine, remarks }),
    onSuccess:()=>{ setAddOpen(false);setPart('');setShortage('1');setCustomer('');setMachine('');setRemarks('');void invalidate(); },
    onError:(error)=>Alert.alert('Could not save diary', error instanceof Error?error.message:'Please try again.'),
  });
  const update=useMutation({
    mutationFn:(cancelled:boolean)=>editShortage(editing!.id,Number(editQty),editRemark,cancelled),
    onSuccess:()=>{setEditing(null);void invalidate();},
    onError:(error)=>Alert.alert('Could not update diary', error instanceof Error?error.message:'Please try again.'),
  });
  const duplicates=pending.filter((item)=>item.part_no===part.replace(/\s+/g,'').toUpperCase() && item.requirement_for===kind);
  function createOrder() {
    try {
      const draft=makeDraft(branch,selection,Object.fromEntries(selection.map((item)=>[item.id,orderQty[item.id]||String(item.unresolved_qty)])));
      storeDiaryDraft(draft);
      router.push({ pathname:'/orders/new',params:{fromDiary:'1'} });
    } catch(error) {
      Alert.alert('Review selected parts',error instanceof Error?error.message:'Unable to prepare order.');
    }
  }
  if(role!=='branch') return <Screen title="Parts Diary"><Text style={styles.muted}>Diary entry is restricted to branch logins.</Text></Screen>;
  return <Screen brandHeader title="Parts Diary" right={<Pressable style={styles.addTop} onPress={()=>setAddOpen(true)}><AppIcon name="package" color="#fff" size={16}/><Text style={styles.addTopText}>Add Part</Text></Pressable>}>
    <Text style={styles.caption}>{branch} · Shared daily shortages · {today}</Text>
    <View style={styles.stats}>
      <Stat label="Today" value={rows.filter((r)=>r.entry_date===today).length}/>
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
      visible.length===0?<Text style={styles.empty}>No diary entries found.</Text>:
      visible.map((item)=>{
        const canSelect=!item.cancelled_at&&item.unresolved_qty>0;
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
            {canSelect?<Pressable onPress={()=>{setEditing(item);setEditQty(String(item.shortage_qty));setEditRemark(item.remarks);}}>
              <Text style={styles.editLink}>Edit</Text></Pressable>:null}
          </View>
        </View>;
      })}
    {selection.length>0?<View style={styles.convertBar}>
      <Text style={styles.selectedLabel}>{selection.length} selected</Text>
      <Pressable onPress={createOrder} style={styles.convertButton}><AppIcon name="package" color="#fff" size={16}/><Text style={styles.convertText}>Create New Order</Text></Pressable>
    </View>:null}
    <Modal visible={addOpen} transparent animationType="slide" onRequestClose={()=>setAddOpen(false)}>
      <View style={styles.modalBackdrop}><ScrollView style={{maxHeight:"90%", width:"100%"}} contentContainerStyle={styles.modalCard} keyboardShouldPersistTaps="handled">
        <View style={styles.modalHead}><Text style={styles.modalTitle}>Add Physical Shortage</Text><Pressable onPress={()=>setAddOpen(false)}><AppIcon name="x" color="#64748B" size={22}/></Pressable></View>
        <Field label="Part Number" value={part} onChangeText={setPart} autoCapitalize="characters" placeholder="Part Master number"/>
        {duplicates.length>0?<Text style={styles.warning}>This part already has {duplicates.length} open shortage(s). Save only if this is an additional requirement.</Text>:null}
        <Text style={styles.fieldLabel}>Requirement For</Text><View style={styles.segment}>
          {(['Stock','Customer'] as const).map((value)=><Pressable key={value} onPress={()=>setKind(value)} style={[styles.segmentBtn,kind===value&&styles.segmentActive]}>
            <Text style={[styles.segmentText,kind===value&&styles.segmentTextActive]}>{value.toUpperCase()}</Text></Pressable>)}
        </View>
        {kind==='Customer'?<><Field label="Customer Name" value={customer} onChangeText={setCustomer} placeholder="Customer name"/><Field label="Machine Number" value={machine} onChangeText={setMachine} autoCapitalize="characters" placeholder="Machine number"/></>:null}
        <Field label="Physical Shortage Qty" value={shortage} onChangeText={(v)=>setShortage(v.replace(/[^0-9]/g,''))} keyboardType="number-pad"/>
        <Field label="Remarks (optional)" value={remarks} onChangeText={setRemarks} placeholder="Reason for shortage"/>
        <Pressable disabled={add.isPending||!part.trim()} onPress={()=>add.mutate()} style={[styles.primaryBtn,(add.isPending||!part.trim())&&styles.disabled]}>
          <Text style={styles.primaryText}>{add.isPending?'Saving…':'Save to Shared Diary'}</Text></Pressable>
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
function Stat({label,value}:{label:string;value:number}) {return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;}
function Field({label,...props}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder?:string;keyboardType?:'number-pad';autoCapitalize?:'characters'}) {
  return <View><Text style={styles.fieldLabel}>{label}</Text><TextInput {...props} style={styles.field} placeholderTextColor="#94A3B8"/></View>;
}
const styles=StyleSheet.create({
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
  modalCard:{backgroundColor:'#fff',borderRadius:18,padding:17,gap:11,maxHeight:'92%'},
  modalHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,marginBottom:2},
  modalTitle:{fontSize:17,color:'#0F172A',fontWeight:'900',flex:1},
  fieldLabel:{fontSize:11,fontWeight:'800',color:'#475569',marginBottom:4},
  field:{height:43,borderWidth:1,borderColor:'#CBD5E1',borderRadius:10,paddingHorizontal:11,fontSize:12,color:'#0F172A'},
  segment:{flexDirection:'row',gap:7},segmentBtn:{flex:1,padding:10,borderWidth:1,borderColor:'#CBD5E1',borderRadius:10,alignItems:'center'},
  segmentActive:{borderColor:navy,backgroundColor:'#EFF6FF'},
  segmentText:{fontWeight:'800',fontSize:11,color:'#64748B'},segmentTextActive:{color:navy},
  warning:{backgroundColor:'#FFFBEB',borderRadius:8,padding:8,fontSize:11,color:'#92400E'},
  primaryBtn:{minHeight:44,backgroundColor:navy,borderRadius:11,alignItems:'center',justifyContent:'center'},
  primaryText:{color:'#fff',fontWeight:'900',fontSize:12},disabled:{opacity:.5},
  cancelText:{fontSize:11,fontWeight:'700',textAlign:'center',color:'#64748B',padding:7},
});
