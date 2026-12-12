import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Animated, Easing, ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { AppIcon } from '@/components/AppIcon';
import { Screen } from '@/components/Screen';
import { StateView } from '@/components/StateView';
import { getPartLocationResult, type PartLocation } from '@/services/partLocation';
import { formatMoney } from '@/services/orders';
import { colors, spacing } from '@/theme/tokens';

function LocationRow({location,index}:{location:PartLocation;index:number}) {
  const [open,setOpen]=useState(false);
  return <View style={styles.locationRow}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Location ${location.location}, ${open?'collapse':'expand'} details`} onPress={()=>setOpen(value=>!value)} style={styles.locationHeader}>
      <View style={styles.locationIndex}><Text style={styles.locationIndexText}>{String(index+1).padStart(2,'0')}</Text></View>
      <AppIcon name="inventory" size={16} color="#087B58"/>
      <View style={styles.copy}><Text style={styles.location}>{location.location}</Text><Text style={styles.locationCaption}>STORAGE LOCATION</Text></View>
      <AppIcon name="check" size={17} color="#13A37A"/>
    </Pressable>
    {open?<View style={styles.locationBody}>
      <Text style={styles.locationBodyText}>Location confirmed in Part Location master</Text>
      <Text style={styles.quantityNote}>Rack/bin quantity is not recorded in the current location data.</Text>
    </View>:null}
  </View>;
}

export default function PartLocationFinderScreen() {
  const { role } = useAuth();
  const [partNo,setPartNo] = useState('');
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState('');
  const [result,setResult] = useState<Awaited<ReturnType<typeof getPartLocationResult>> | null>(null);
  const [recent,setRecent] = useState<string[]>([]);
  const requestRef = useRef(0);
  const [scannerOpen,setScannerOpen] = useState(false);
  const [torch,setTorch] = useState(false);
  const [permission,requestPermission] = useCameraPermissions();
  const scanLocked = useRef(false);
  const lastUnsupportedScan = useRef('');
  const [scanHint,setScanHint] = useState('Align the part-number barcode inside the frame.');
  const pulse = useRef(new Animated.Value(1)).current;
  const hasLocations = Boolean(result?.locations.length);

  useEffect(()=>{
    if(!hasLocations){pulse.setValue(1);return;}
    const animation=Animated.loop(Animated.sequence([
      Animated.timing(pulse,{toValue:1.012,duration:1100,easing:Easing.inOut(Easing.ease),useNativeDriver:true}),
      Animated.timing(pulse,{toValue:1,duration:1100,easing:Easing.inOut(Easing.ease),useNativeDriver:true}),
      Animated.delay(700),
    ]));
    animation.start();
    return ()=>animation.stop();
  },[hasLocations,pulse]);

  async function search(value = partNo) {
    const normalized=value.trim().replace(/\s+/g,'').toUpperCase();
    if(!normalized){setMessage('Enter a part number to search.');return;}
    const requestId=++requestRef.current;
    setPartNo(normalized);
    setLoading(true);setMessage('');setResult(null);
    try {
      const data=await getPartLocationResult(normalized);
      if(requestId!==requestRef.current)return;
      setResult(data);
      setRecent(previous=>[normalized,...previous.filter(part=>part!==normalized)].slice(0,5));
      if(!data.part && !data.locations.length)setMessage('Part details and location were not found.');
      else if(!data.locations.length)setMessage('No active storage location is mapped for this part.');
    } catch(error) {
      if(requestId!==requestRef.current)return;
      setMessage(error instanceof Error?error.message:'Lookup failed.');
    } finally {if(requestId===requestRef.current)setLoading(false);}
  }

  async function openScanner(){
    if(!permission?.granted){
      const next=await requestPermission();
      if(!next.granted){setMessage('Camera permission is required to scan part barcodes.');return;}
    }
    scanLocked.current=false;
    lastUnsupportedScan.current='';
    setScanHint('Align the part-number barcode inside the frame.');
    setScannerOpen(true);
  }

  function handleScan(data:string){
    if(scanLocked.current)return;
    const raw=data.trim();
    // Supplier QR links are not part numbers. Keep scanning until the actual label is centered.
    if(/^https?:\/\//i.test(raw) || /(?:^|\s)www\./i.test(raw)){
      if(lastUnsupportedScan.current!==raw){
        lastUnsupportedScan.current=raw;
        setScanHint('QR link detected. Move closer and align the part-number barcode.');
      }
      return;
    }
    const value=raw.replace(/\s+/g,'').toUpperCase();
    // JCB part numbers use digits / letters, usually with a separator e.g. 320/A7358.
    // Require a reasonably structured code; do not submit random surrounding labels.
    if(!/^[A-Z0-9][A-Z0-9/-]{4,29}$/.test(value) || !/[0-9]/.test(value)){
      setScanHint('Unsupported code. Align the part-number barcode.');
      return;
    }
    scanLocked.current=true;
    setScannerOpen(false);
    setPartNo(value);
    void search(value);
  }

  if(role==='accounts')return <View style={styles.center}><StateView icon="alert" tone="error" title="Part Location unavailable" message="This workflow is not available for Accounts."/></View>;

  const stock=result?.inventory;
  const reportDate=stock?.reportDate?stock.reportDate.split('-').reverse().join('/'):'Not uploaded';

  return <Screen title="Part Location" subtitle="Find Jabalpur stock and storage locations">
    <View style={styles.intro}>
      <View style={styles.copy}><View style={styles.introEyebrow}><View style={styles.liveDot}/><Text style={styles.introKicker}>JABALPUR PARTS · LIVE FINDER</Text></View><Text style={styles.introTitle}>Find it. Locate it.</Text><Text style={styles.introSubtitle}>One search for stock and storage locations.</Text></View>
      <View style={styles.introIcon}><AppIcon name="inventory" size={24} color="#CEEDFA"/></View>
    </View>
    <Text style={styles.searchLabel}>SEARCH PART NUMBER</Text>
    <View style={styles.searchRow}>
      <View style={styles.search}>
        <AppIcon name="search" size={16} color={colors.textMuted}/>
        <TextInput autoCapitalize="characters" autoCorrect={false} value={partNo} onChangeText={value=>{requestRef.current+=1;setLoading(false);setPartNo(value);setResult(null);setMessage('');}} onSubmitEditing={()=>void search()} returnKeyType="search" placeholder="Part No." placeholderTextColor={colors.textMuted} style={styles.input}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Scan part barcode" onPress={()=>void openScanner()} style={styles.scanButton}>
          <AppIcon name="scan" size={20} color={colors.blue}/>
        </Pressable>
      </View>
      <Pressable onPress={()=>void search()} disabled={loading||!partNo.trim()} style={[styles.searchButton,(loading||!partNo.trim())&&styles.disabled]}>
        {loading?<ActivityIndicator color="#fff"/>:<Text style={styles.searchText}>Find</Text>}
      </Pressable>
    </View>
    {recent.length>0 && !result && !loading?<View style={styles.recentWrap}><Text style={styles.recentTitle}>RECENT SEARCHES</Text><View style={styles.recentRow}>{recent.map(value=><Pressable key={value} onPress={()=>void search(value)} style={styles.recentChip}><Text style={styles.recentChipText}>{value}</Text></Pressable>)}</View></View>:null}
    {result?.part?<View style={[styles.partRow,hasLocations&&styles.partFound]}>
      <View style={styles.partIcon}><AppIcon name="package" size={16} color={colors.navy}/></View>
      <View style={styles.copy}>
        <Text style={styles.partNo}>{result.part.part_no}</Text>
        <Text numberOfLines={2} style={styles.description}>{result.part.description||'No description'}</Text>
        <Text style={styles.meta}>DNP {formatMoney(result.part.dnp)} · {result.part.cat1||result.part.cat2||'Uncategorised'}</Text>
      </View>
    </View>:null}
    {result?<View style={styles.stockMetrics}>
      <View style={styles.stockCard}>
        <Text style={styles.stockLabel}>JABALPUR AVAILABLE QTY</Text>
        <View style={styles.stockBigRow}><Text style={styles.stockCount}>{stock?.available && stock.quantity!=null?stock.quantity.toLocaleString('en-IN',{maximumFractionDigits:2}):'—'}</Text><Text style={styles.unitLabel}>DBMS PCS</Text></View>
        <Text style={styles.stockCaption}>{stock?.available?'DBMS · '+reportDate:stock?.warning||'Not in latest Jabalpur report'}</Text>
      </View>
      <View style={styles.locationsCard}>
        <Text style={styles.locationsLabel}>MAPPED LOCATIONS</Text>
        <Text style={styles.locationsCount}>{result.locations.length}</Text>
        <Text style={styles.locationsCaption}>Active location master</Text>
      </View>
    </View>:null}
    {result && !loading?<Pressable accessibilityRole="button" onPress={()=>void search(result.part?.part_no||partNo)} style={styles.refresh}><AppIcon name="refresh" size={14} color={colors.navy}/><Text style={styles.refreshText}>Refresh Jabalpur stock & locations</Text></Pressable>:null}
    {hasLocations?<Animated.View style={[styles.foundPanel,{transform:[{scale:pulse}]}]}>
      <View style={styles.foundHeading}>
        <View style={styles.foundIcon}><AppIcon name="mapPin" size={19} color="#1C7399"/></View>
        <View style={styles.copy}><Text style={styles.foundTitle}>Storage locations</Text><Text style={styles.foundSubtitle}>{result!.locations.length} mapped · Tap for details</Text></View>
        <View style={styles.countPill}><Text style={styles.countPillText}>{result!.locations.length} FOUND</Text></View>
      </View>
      {result!.locations.map((location,index)=><LocationRow key={location.id} location={location} index={index}/>)}
      <Text style={styles.quantityDisclosure}>Jabalpur DBMS quantity is a branch total, not a rack-wise physical count.</Text>
    </Animated.View>:null}
    {message?<View style={styles.message}><AppIcon name="alert" size={14} color={colors.warning}/><Text style={styles.messageText}>{message}</Text></View>:null}
    {['manager','admin','developer'].includes(role??'')?<Pressable onPress={()=>router.push('/parts/location-manage')} style={styles.manage}>
      <AppIcon name="inventory" size={14} color={colors.navy}/><Text style={styles.manageText}>Manage locations</Text><AppIcon name="chevronRight" size={14} color={colors.navy}/>
    </Pressable>:null}
    <Modal visible={scannerOpen} animationType="slide" onRequestClose={()=>setScannerOpen(false)}>
      <View style={styles.scannerPage}>
        {scannerOpen&&permission?.granted?<CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{barcodeTypes:['code128','code39','code93','ean13','ean8','upc_a','upc_e','itf14','pdf417','qr']}}
          onBarcodeScanned={({data})=>handleScan(data)}
        />:null}
        <View style={styles.cameraOverlay} pointerEvents="box-none">
          <View style={styles.cameraTop}>
            <View>
              <Text style={styles.scannerTitle}>Scan Part Barcode</Text>
              <Text style={styles.scannerSub}>Part Location Finder</Text>
            </View>
            <View style={styles.cameraActions}>
              <Pressable accessibilityRole="button" accessibilityLabel={torch?'Turn torch off':'Turn torch on'} onPress={()=>setTorch(value=>!value)} style={styles.cameraControl}>
                <Text style={styles.cameraControlText}>{torch?'Torch Off':'Torch On'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Close scanner" onPress={()=>setScannerOpen(false)} style={styles.cameraClose}>
                <AppIcon name="x" size={22} color="#fff"/>
              </Pressable>
            </View>
          </View>
          <View style={styles.cameraFrameWrap}>
            <View style={styles.focusBox}>
              <View style={[styles.corner,styles.cornerTL]}/>
              <View style={[styles.corner,styles.cornerTR]}/>
              <View style={[styles.corner,styles.cornerBL]}/>
              <View style={[styles.corner,styles.cornerBR]}/>
              <AppIcon name="scan" size={26} color="#D7E8FF"/>
              <Text style={styles.focusLabel}>PART BARCODE</Text>
            </View>
          </View>
          <View style={styles.scannerHintWrap}>
            <Text style={styles.scannerHint}>{scanHint}</Text>
          </View>
        </View>
      </View>
    </Modal>
  </Screen>;
}

const styles=StyleSheet.create({
  locationsLabel:{fontSize:10,fontWeight:'900',letterSpacing:.5,color:'#557C98'},
  locationsCount:{fontSize:44,fontWeight:'900',color:'#0D3557',marginTop:7,letterSpacing:-1.5},
  locationsCaption:{fontSize:10,fontWeight:'700',color:'#60839B',marginTop:8,lineHeight:15},

  introEyebrow:{flexDirection:'row',alignItems:'center',gap:7,marginBottom:10},
  liveDot:{width:7,height:7,borderRadius:4,backgroundColor:'#51E0AD'},
  introKicker:{fontSize:9,fontWeight:'900',letterSpacing:1.15,color:'#BCDDEA'},
  searchLabel:{fontSize:10,fontWeight:'900',letterSpacing:1.2,color:'#587992',marginTop:3},
  stockBigRow:{flexDirection:'row',alignItems:'baseline',gap:8},
  unitLabel:{fontSize:9,fontWeight:'800',color:'#B7DAEA'},
  locationCaption:{marginTop:4,fontSize:9,fontWeight:'800',letterSpacing:.8,color:'#859BAB'},
  countPill:{borderRadius:20,paddingVertical:7,paddingHorizontal:10,backgroundColor:'#E7F4FC'},
  countPillText:{fontSize:9,fontWeight:'900',color:'#216B8E'},

 intro:{minHeight:145,flexDirection:'row',gap:10,alignItems:'center',backgroundColor:'#0D3557',borderRadius:23,borderColor:'#194F78',borderWidth:1,padding:21,shadowColor:'#092E55',shadowOpacity:.16,shadowRadius:20,shadowOffset:{width:0,height:9},elevation:5},
 introIcon:{width:55,height:55,backgroundColor:'#FFFFFF16',alignItems:'center',justifyContent:'center',borderRadius:16,borderWidth:1,borderColor:'#FFFFFF22'},
 introTitle:{color:'#fff',fontSize:23,fontWeight:'900',letterSpacing:-.6},
 introSubtitle:{color:'#BDDBEC',fontSize:11,marginTop:5,lineHeight:17},
 recentWrap:{gap:7},recentTitle:{fontSize:10,fontWeight:'900',color:'#6D8196',letterSpacing:.6},
 recentRow:{flexDirection:'row',flexWrap:'wrap',gap:7},
 recentChip:{borderRadius:9,backgroundColor:'#fff',borderWidth:1,borderColor:'#DCE6F1',paddingHorizontal:10,paddingVertical:8},
 recentChipText:{fontSize:11,color:colors.navy,fontWeight:'800'},
 stockMetrics:{flexDirection:'row',gap:10},
 stockCard:{flex:1.3,minWidth:0,padding:16,borderWidth:1,borderColor:'#1A557E',borderRadius:20,backgroundColor:'#0D3557',justifyContent:'space-between',minHeight:160,shadowColor:'#06335C',shadowOpacity:.16,shadowRadius:14,elevation:3},
 locationsCard:{flex:1,minWidth:0,padding:14,borderWidth:1,borderColor:'#DCE9F1',borderRadius:20,backgroundColor:'#EDF6FC',justifyContent:'space-between',minHeight:160},
 stockLabel:{fontSize:9,fontWeight:'900',letterSpacing:.5,color:'#A8CDDF'},
 stockCount:{fontSize:44,fontWeight:'900',color:'#FFFFFF',marginTop:7,letterSpacing:-1.5},
 stockCaption:{fontSize:10,fontWeight:'700',color:'#B6D5E5',marginTop:8,lineHeight:15},
 quantityDisclosure:{fontSize:10,color:'#64748B',lineHeight:15,marginTop:3},
 refresh:{minHeight:46,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:9,borderColor:'#D4E5F0',borderWidth:1,borderRadius:13,backgroundColor:'#fff'},
 refreshText:{fontSize:11,fontWeight:'800',color:colors.navy},

 center:{flex:1,justifyContent:'center',padding:spacing.xl,backgroundColor:colors.background},
 searchRow:{flexDirection:'row',gap:9},search:{flex:1,minHeight:56,flexDirection:'row',alignItems:'center',gap:9,borderWidth:1,borderColor:'#BDD9E8',borderRadius:16,paddingHorizontal:12,backgroundColor:'#fff',shadowColor:'#113D5B',shadowOpacity:.05,shadowRadius:8,elevation:2},
 input:{flex:1,minHeight:54,color:'#0C2C4A',fontWeight:'800',fontSize:14},scanButton:{width:43,height:43,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:'#E4F3FC'},
 searchButton:{width:74,minHeight:56,alignItems:'center',justifyContent:'center',borderRadius:16,backgroundColor:'#0B3559',shadowColor:'#0A4165',shadowOpacity:.2,shadowRadius:8,elevation:2},searchText:{color:'#fff',fontSize:12,fontWeight:'900'},disabled:{opacity:.5},
 partRow:{minHeight:95,flexDirection:'row',alignItems:'center',gap:12,padding:15,borderRadius:19,borderWidth:1,borderColor:'#DFE9F2',backgroundColor:'#F9FCFF'},
 partFound:{borderColor:'#C9E4EE',backgroundColor:'#F8FBFF'},partIcon:{width:46,height:46,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:'#E5F2FA'},
 copy:{flex:1,minWidth:0},partNo:{color:'#0C2C4A',fontSize:19,fontWeight:'900',letterSpacing:-.35},description:{color:'#647E93',fontSize:11,fontWeight:'700',marginTop:4},meta:{color:'#25688B',fontSize:10,fontWeight:'900',marginTop:5},
 foundPanel:{gap:11,padding:15,borderRadius:20,borderWidth:1,borderColor:'#DFEAF2',backgroundColor:'#F7FBFF',shadowColor:'#113C61',shadowOpacity:.06,shadowRadius:12,elevation:2},
 foundHeading:{flexDirection:'row',gap:9,alignItems:'center',paddingVertical:4},foundIcon:{width:40,height:40,borderRadius:12,backgroundColor:'#E4F3FC',alignItems:'center',justifyContent:'center'},
 foundTitle:{color:'#103650',fontSize:16,fontWeight:'900'},foundSubtitle:{color:'#7996A9',fontSize:10,marginTop:4},
 locationRow:{borderRadius:16,borderWidth:1,borderColor:'#D4E6EF',backgroundColor:'#FFFFFF',overflow:'hidden'},
 locationHeader:{minHeight:74,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:13},
 locationIndex:{width:31,height:31,borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:'#E5F3FC'},locationIndexText:{color:'#236D94',fontSize:11,fontWeight:'900'},
 location:{color:'#123850',fontSize:14,fontWeight:'900'},locationBody:{paddingHorizontal:12,paddingBottom:10,gap:4,borderTopColor:'#E0F1E8',borderTopWidth:1,paddingTop:8},
 locationBodyText:{fontSize:10,color:'#287357',fontWeight:'700'},quantityNote:{fontSize:9,color:'#64748B'},
 message:{flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:10,paddingVertical:9,borderRadius:10,backgroundColor:colors.warningSoft},
 messageText:{flex:1,color:colors.warning,fontSize:10,fontWeight:'700'},
 manage:{minHeight:45,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,borderRadius:11,borderWidth:1,borderColor:'#DDE4EC',backgroundColor:'#fff'},manageText:{color:colors.navy,fontSize:10,fontWeight:'900'},
 scannerPage:{flex:1,backgroundColor:'#06172D'},
 cameraOverlay:{...StyleSheet.absoluteFill,justifyContent:'space-between',backgroundColor:'rgba(4,15,30,.26)'},
 cameraTop:{paddingTop:48,paddingHorizontal:18,paddingBottom:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:'rgba(6,23,45,.84)'},
 scannerTitle:{fontSize:20,fontWeight:'900',color:'#fff'},
 scannerSub:{marginTop:2,fontSize:9,fontWeight:'800',color:'#BFD3EE',letterSpacing:.6},
 cameraActions:{flexDirection:'row',alignItems:'center',gap:8},
 cameraControl:{minHeight:40,justifyContent:'center',paddingHorizontal:12,borderRadius:10,backgroundColor:'rgba(11,31,58,.88)',borderWidth:1,borderColor:'rgba(255,255,255,.18)'},
 cameraControlText:{color:'#fff',fontSize:10,fontWeight:'900'},
 cameraClose:{width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(11,31,58,.88)',borderWidth:1,borderColor:'rgba(255,255,255,.18)'},
 cameraFrameWrap:{flex:1,alignItems:'center',justifyContent:'center',paddingHorizontal:22},
 focusBox:{width:'82%',height:164,borderRadius:18,borderWidth:2.5,borderColor:'#FFFFFF',alignItems:'center',justifyContent:'center',gap:8,backgroundColor:'rgba(5,20,40,.10)'},
 focusLabel:{color:'#EAF3FF',fontSize:10,fontWeight:'900',letterSpacing:1.2},
 corner:{position:'absolute',width:28,height:28,borderColor:'#7FC2FF'},
 cornerTL:{top:-3,left:-3,borderTopWidth:4,borderLeftWidth:4,borderTopLeftRadius:18},
 cornerTR:{top:-3,right:-3,borderTopWidth:4,borderRightWidth:4,borderTopRightRadius:18},
 cornerBL:{bottom:-3,left:-3,borderBottomWidth:4,borderLeftWidth:4,borderBottomLeftRadius:18},
 cornerBR:{bottom:-3,right:-3,borderBottomWidth:4,borderRightWidth:4,borderBottomRightRadius:18},
 scannerHintWrap:{paddingHorizontal:20,paddingVertical:18,backgroundColor:'rgba(6,23,45,.88)'},
 scannerHint:{textAlign:'center',color:'#E2EAF7',fontSize:11,lineHeight:17,fontWeight:'700'},
});