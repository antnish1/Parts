import { useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { clearDiaryDraft, getDiaryDraft, type DiaryDraft } from '@/services/partsDiary';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/AuthProvider';
import { HomeBrandHeader } from '@/components/HomeBrandHeader';
import { AppIcon } from '@/components/AppIcon';
import { createOrder, getApprovers, getInTransitQty, lookupMachine, lookupPart, normalizeMachineNo, normalizePartNo, type Approver } from '@/services/newOrder';
import { colors, radius, spacing } from '@/theme/tokens';

type ItemLine = { id: string; partNo: string; description: string; dnp: number | null; qty: string; category: string; inTransitQty: number; loading: boolean };

const ORDER_TYPES = ['VOR', 'SOP', 'ZSPL', 'ZMAC', 'LUBES'];
const ORDER_FOR = ['Customer', 'Stock'];
const MACHINE_TYPES = ['U/W', 'B/W'];

function blankItem(): ItemLine {
  return { id: `${Date.now()}-${Math.random()}`, partNo: '', description: '', dnp: null, qty: '', category: '', inTransitQty: 0, loading: false };
}

export default function NewOrderScreen() {
  const { profile, role } = useAuth();
  const params = useLocalSearchParams<{fromDiary?: string}>();
  const [activeDiaryDraft] = useState<DiaryDraft | null>(() => params.fromDiary === '1' ? getDiaryDraft() : null);
  const queryClient = useQueryClient();
  const approvers = useQuery({ queryKey: ['mobile-approvers'], queryFn: getApprovers });
  const [orderType, setOrderType] = useState('');
  const [orderFor, setOrderFor] = useState('');
  const [approver, setApprover] = useState<Approver | null>(null);
  const [machineNo, setMachineNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [machineType, setMachineType] = useState('');
  const [callId, setCallId] = useState('');
  const [items, setItems] = useState<ItemLine[]>([blankItem()]);
  const [machineBusy, setMachineBusy] = useState(false);
  const [missingMachineOpen, setMissingMachineOpen] = useState(false);
  const [manualCustomer, setManualCustomer] = useState('');
  const [manualCustomerError, setManualCustomerError] = useState('');
  const lastMachineLookupRef = useRef('');
  const machineLookupRunningRef = useRef(false);
  const [approverOpen, setApproverOpen] = useState(false);
  const [choiceOpen, setChoiceOpen] = useState<'type' | 'for' | null>(null);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState<{ orderNo: string; warning?: string | null } | null>(null);

  const branch = profile?.branch ?? '';
  const total = useMemo(() => items.reduce((sum, item) => sum + (item.dnp ?? 0) * Number(item.qty || 0), 0), [items]);
  const busyPart = items.some((item) => item.loading);

  const mutation = useMutation({
    mutationFn: createOrder,
    onSuccess: (result) => {
      setSuccess({ orderNo: result.order_no, warning: result.warning });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (activeDiaryDraft) { clearDiaryDraft(); void queryClient.invalidateQueries({ queryKey: ['mobile-diary'] }); }
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Order creation failed.'),
  });

  useEffect(() => {
    if (!activeDiaryDraft) return;
    setOrderFor(activeDiaryDraft.orderFor);
    setOrderType(activeDiaryDraft.orderFor === 'Stock' ? 'SOP' : '');
    setMachineNo(activeDiaryDraft.machineNo);
    setCustomerName(activeDiaryDraft.customerName);
    setItems(activeDiaryDraft.items.map((item, index) => ({
      id: 'diary-'+index, partNo:item.partNo, description:item.description, dnp:item.dnp,
      qty:String(item.qty), category:'', inTransitQty:0, loading:false,
    })));
  }, [activeDiaryDraft]);

  if (!['branch','manager','admin','developer'].includes(role||'')) {
    return <SafeAreaView style={styles.center}><Text style={styles.error}>New Order is available to Branch users.</Text><Pressable onPress={() => router.back()}><Text style={styles.link}>Go back</Text></Pressable></SafeAreaView>;
  }

  function selectOrderType(value: string) {
    setOrderType(value);
    if (value === 'VOR') setOrderFor('Customer');
  }

  async function searchMachine() {
    if (orderFor === 'Stock' || missingMachineOpen || machineLookupRunningRef.current) return;
    const normalized = normalizeMachineNo(machineNo);
    if (!normalized || normalized === lastMachineLookupRef.current) return;
    machineLookupRunningRef.current = true;
    lastMachineLookupRef.current = normalized;
    setMachineBusy(true);
    setMessage('');
    try {
      const machine = await lookupMachine(normalized);
      setMachineNo(normalized);
      if (machine?.customer_name) {
        setCustomerName(machine.customer_name);
      } else {
        setCustomerName('');
        setManualCustomer('');
        setManualCustomerError('');
        Keyboard.dismiss();
        setMissingMachineOpen(true);
      }
    } catch (error) {
      lastMachineLookupRef.current = '';
      setMessage(error instanceof Error ? error.message : 'Machine lookup failed.');
    } finally {
      machineLookupRunningRef.current = false;
      setMachineBusy(false);
    }
  }

  async function searchPart(id: string) {
    const current = items.find((item) => item.id === id);
    const normalized = normalizePartNo(current?.partNo);
    if (!normalized) return;
    setItems((rows) => rows.map((item) => item.id === id ? { ...item, partNo: normalized, loading: true, description: '', dnp: null, category: '', inTransitQty: 0 } : item));
    setMessage('');
    try {
      const part = await lookupPart(normalized);
      if (!part) throw new Error(`Part not found in part_master: ${normalized}`);
      const inTransitQty = await getInTransitQty(branch, normalized).catch(() => 0);
      setItems((rows) => rows.map((item) => item.id === id ? { ...item, partNo: part.part_no, description: part.description ?? '', dnp: part.dnp, category: part.cat1 || part.cat2 || '—', inTransitQty, loading: false } : item));
    } catch (error) {
      setItems((rows) => rows.map((item) => item.id === id ? { ...item, loading: false } : item));
      setMessage(error instanceof Error ? error.message : 'Part lookup failed.');
    }
  }

  function updateItem(id: string, patch: Partial<ItemLine>) {
    setItems((rows) => rows.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  function validateAndSubmit() {
    setMessage('');
    if (!branch || !orderType || !orderFor) return setMessage('Order Type and Order For are required.');
    if (!approver) return setMessage('Select an approver.');
    if (orderType === 'VOR' && orderFor !== 'Customer') return setMessage('VOR order must be for Customer.');
    if (orderFor === 'Customer' && (!normalizeMachineNo(machineNo) || !customerName.trim() || !machineType)) return setMessage('Customer order requires machine number, customer name and machine type.');
    if (busyPart) return setMessage('Wait for part lookup to finish.');

    const parsed = items.map((item) => ({
      partNo: normalizePartNo(item.partNo),
      description: item.description.trim(),
      dnp: Number(item.dnp),
      qty: Number(item.qty),
      previous30dQty: item.inTransitQty,
    }));
    const duplicate = parsed.find((item, index) => parsed.findIndex((candidate) => candidate.partNo === item.partNo) !== index);
    if (duplicate) return setMessage(`Duplicate item not allowed: ${duplicate.partNo}`);
    const invalid = parsed.find((item) => !item.partNo || !item.description || !Number.isFinite(item.dnp) || item.dnp < 0 || !Number.isInteger(item.qty) || item.qty < 1);
    if (invalid) return setMessage('Every part must be looked up and have a whole quantity above zero.');

    mutation.mutate({
      ...(activeDiaryDraft ? {diaryLinks:activeDiaryDraft.links, diaryConversionKey:activeDiaryDraft.conversionKey} : {}),
      branch:activeDiaryDraft?.branch || branch,
      orderType,
      orderFor,
      approverId: approver.id,
      machineNo: orderFor === 'Stock' ? '' : normalizeMachineNo(machineNo),
      customerName: orderFor === 'Stock' ? '' : customerName.trim(),
      callId: callId.trim(),
      warrantyStatus: orderFor === 'Stock' ? 'NA' : machineType,
      items: parsed,
    });
  }

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.headerShell}><HomeBrandHeader /></View>
      <View style={styles.orderBackdrop}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {activeDiaryDraft ? <View style={{padding:11,backgroundColor:'#EAF2FF',borderRadius:11,marginBottom:10}}><Text style={{color:'#173B72',fontSize:11,fontWeight:'800'}}>Prepared from Parts Diary · {activeDiaryDraft.links.length} shortage(s). Review quantities and complete all mandatory details.</Text></View> : null}
          <View style={styles.titleRow}><Text style={styles.title}>New Order</Text><Text style={styles.subtitleRight} numberOfLines={1}>{branch} · {profile?.fullName}</Text></View>

          <Section title="Order setup">
            <View style={styles.twoColumns}>
              <View style={styles.column}><Label text="Order Type" /><Pressable accessibilityRole="button" style={styles.select} onPress={() => setChoiceOpen('type')}><Text style={[orderType ? styles.selectValue : styles.placeholder, styles.selectText]} numberOfLines={1}>{orderType || 'Select type'}</Text><AppIcon name="chevronDown" size={15} color={colors.navy} strokeWidth={2} /></Pressable></View>
              <View style={styles.column}><Label text="Order For" /><Pressable accessibilityRole="button" style={styles.select} onPress={() => setChoiceOpen('for')}><Text style={[orderFor ? styles.selectValue : styles.placeholder, styles.selectText]} numberOfLines={1}>{orderFor || 'Select for'}</Text><AppIcon name="chevronDown" size={15} color={colors.navy} strokeWidth={2} /></Pressable></View>
            </View>
            <Label text="Approved By" />
            <Pressable style={styles.select} onPress={() => setApproverOpen(true)}><Text style={[approver ? styles.selectValue : styles.placeholder, styles.selectText]} numberOfLines={1}>{approver ? `${approver.full_name} (${approver.role})` : 'Select approver'}</Text><AppIcon name="chevronDown" size={15} color={colors.navy} strokeWidth={2} /></Pressable>
          </Section>

          <Section title="Customer details">
            <View style={styles.twoColumns}>
              <View style={styles.column}>
                <Label text="Machine Number" />
                <TextInput editable={orderFor !== 'Stock' && !machineBusy} autoCapitalize="characters" value={machineNo} onChangeText={(value) => { lastMachineLookupRef.current = ''; setMachineNo(value); setCustomerName(''); }} onEndEditing={() => void searchMachine()} onSubmitEditing={() => void searchMachine()} returnKeyType="search" placeholder={orderFor === 'Stock' ? 'Not required' : 'Machine no.'} placeholderTextColor={colors.textMuted} style={styles.input} />
              </View>
              <View style={styles.column}>
                <Label text="Customer Name" />
                <View style={styles.readOnly}><Text numberOfLines={1} style={customerName ? styles.readOnlyValue : styles.placeholder}>{machineBusy ? 'Looking up…' : orderFor === 'Stock' ? 'Not required' : customerName || 'Auto-fetched'}</Text></View>
              </View>
            </View>
            <View style={styles.twoColumns}>
              <View style={styles.column}>
                <Label text="Machine Type" />
                <View style={styles.machineTypeRow}>
                  {MACHINE_TYPES.map((value) => (
                    <Pressable key={value} disabled={orderFor === 'Stock'} onPress={() => setMachineType(value)} style={[styles.machineTypeChip, machineType === value && styles.chipActive, orderFor === 'Stock' && styles.disabled]}>
                      <Text style={[styles.chipText, machineType === value && styles.chipTextActive]}>{value}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.column}>
                <Label text="Call ID" />
                <TextInput value={callId} onChangeText={setCallId} placeholder="Enter Call ID" placeholderTextColor={colors.textMuted} style={styles.input} />
              </View>
            </View>
          </Section>

          <View style={styles.partsHeader}>
            <Text style={styles.title}>Parts</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Add part" onPress={() => setItems((rows) => [...rows, blankItem()])} style={({ pressed }) => [styles.addPartButton, pressed && styles.pressed]}>
              <Text style={styles.addPartButtonText}>+ Add Part</Text>
            </Pressable>
          </View>
          {items.map((item, index) => (
            <View key={item.id} style={styles.partCard}>
              <View style={styles.partTop}><Text style={styles.partIndex}>Part {index + 1}</Text>{items.length > 1 ? <Pressable onPress={() => setItems((rows) => rows.filter((row) => row.id !== item.id))}><Text style={styles.remove}>Remove</Text></Pressable> : null}</View>
              <View style={styles.twoColumns}>
                <View style={[styles.column, { flex: 2 }]}>
                  <Label text="Part Number" />
                  <TextInput autoCapitalize="characters" editable={!item.loading} value={item.partNo} onChangeText={(value) => updateItem(item.id, { partNo: value, description: '', dnp: null, category: '', inTransitQty: 0 })} onEndEditing={() => void searchPart(item.id)} onSubmitEditing={() => void searchPart(item.id)} returnKeyType="search" placeholder="Part No." placeholderTextColor={colors.textMuted} style={styles.input} />
                </View>
                <View style={styles.column}>
                  <Label text="Quantity" />
                  <TextInput keyboardType="number-pad" value={item.qty} onChangeText={(value) => updateItem(item.id, { qty: value.replace(/[^0-9]/g, '') })} placeholder="Qty" placeholderTextColor={colors.textMuted} style={styles.input} />
                </View>
              </View>
              <View style={styles.infoGrid}>
                <Mini label="Description" value={item.loading ? 'Looking up…' : item.description || '—'} />
                <Mini label="DNP" value={item.dnp == null ? '—' : `₹${item.dnp.toLocaleString('en-IN')}`} />
                <Mini label="In Transit" value={String(item.inTransitQty)} />
                <Mini label="Line Value" value={`₹${((item.dnp ?? 0) * Number(item.qty || 0)).toLocaleString('en-IN')}`} />
              </View>
            </View>
          ))}

          
          <View style={styles.summaryRow}>
            <View style={styles.totalCard}><Text numberOfLines={1} style={styles.totalLabel}>{items.length} item(s)</Text><Text numberOfLines={1} style={styles.totalValue}>₹{total.toLocaleString('en-IN')}</Text></View>
          </View>
          <View style={styles.actionRow}>
            <Pressable accessibilityRole="button" onPress={() => { if (activeDiaryDraft) { clearDiaryDraft(); router.replace('/parts/diary'); } else router.replace('/(tabs)/work'); }} disabled={mutation.isPending} style={({ pressed }) => [styles.cancelOrder, pressed && styles.pressed]}><Text style={styles.cancelOrderText}>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={mutation.isPending || machineBusy || busyPart} onPress={validateAndSubmit} style={({ pressed }) => [styles.submit, (pressed || mutation.isPending) && styles.pressed]}>{mutation.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit Order</Text>}</Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </View>
      <View style={styles.bottomNav}>
        {([
          ['Home', 'home', '/(tabs)/home'],
          ['Work', 'work', '/(tabs)/work'],
          ['Search', 'search', '/(tabs)/search'],
          ['Activity', 'activity', '/(tabs)/activity'],
          ['More', 'more', '/(tabs)/more'],
        ] as const).map(([label, icon, destination]) => (
          <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.replace(destination)} style={styles.navItem}>
            <AppIcon name={icon} size={19} color="#AEC2DC" strokeWidth={1.8} />
            <Text style={styles.navText}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Modal visible={Boolean(message)} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setMessage('')}>
        <View style={styles.errorBackdrop}>
          <View style={styles.errorDialog} accessibilityRole="alert">
            <View style={styles.errorHeader}>
              <AppIcon name="alert" size={18} color={colors.danger} strokeWidth={2} />
              <Text style={styles.errorTitle}>Action required</Text>
            </View>
            <View style={styles.errorBodyRow}>
              <Text style={styles.errorDetail}>{message}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close error" onPress={() => setMessage('')} style={styles.errorDismiss}>
                <Text style={styles.errorDismissText}>OK</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={choiceOpen !== null} transparent animationType="fade" onRequestClose={() => setChoiceOpen(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setChoiceOpen(null)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{choiceOpen === 'type' ? 'Order Type' : 'Order For'}</Text>
            {(choiceOpen === 'type' ? ORDER_TYPES : ORDER_FOR).map((value) => (
              <Pressable key={value} disabled={choiceOpen === 'for' && orderType === 'VOR' && value === 'Stock'} style={styles.sheetRow} onPress={() => {
                if (choiceOpen === 'type') selectOrderType(value);
                else { setOrderFor(value); if (value === 'Stock') { setMachineNo(''); setCustomerName(''); setMachineType(''); } }
                setChoiceOpen(null);
              }}><Text style={styles.sheetRowTitle}>{value}</Text></Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
      <Modal visible={approverOpen} transparent animationType="slide" onRequestClose={() => setApproverOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setApproverOpen(false)}><Pressable style={styles.sheet} onPress={() => undefined}><Text style={styles.sheetTitle}>Select approver</Text>{(approvers.data ?? []).map((item) => <Pressable key={item.id} style={styles.sheetRow} onPress={() => { setApprover(item); setApproverOpen(false); }}><View><Text style={styles.sheetRowTitle}>{item.full_name}</Text><Text style={styles.sheetRowMeta}>{item.role} · {item.branch}</Text></View></Pressable>)}</Pressable></Pressable>
      </Modal>

      <Modal visible={missingMachineOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => { Keyboard.dismiss(); setMissingMachineOpen(false); setManualCustomerError(''); }}>
        <View style={styles.machineModalBackdrop}>
          <View style={styles.machineDialog}>
            <Text style={styles.sheetTitle}>Machine not found</Text>
            <Text style={styles.dialogText}>{normalizeMachineNo(machineNo)} is not in machine master. Enter Customer Name; the server will attempt to save the machine when the order is created.</Text>
            <TextInput value={manualCustomer} onChangeText={(value) => { setManualCustomer(value); setManualCustomerError(''); }} placeholder="Customer name" placeholderTextColor={colors.textMuted} style={styles.input} returnKeyType="done" />
            {manualCustomerError ? <Text style={styles.machineFieldError}>{manualCustomerError}</Text> : null}
            <View style={styles.machineActions}>
              <Pressable accessibilityRole="button" onPress={() => { Keyboard.dismiss(); setMissingMachineOpen(false); setManualCustomerError(''); }} style={styles.machineCancel}>
                <Text style={styles.cancel}>Cancel</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => {
                if (!manualCustomer.trim()) { setManualCustomerError('Enter customer name.'); return; }
                setCustomerName(manualCustomer.trim());
                Keyboard.dismiss();
                setMissingMachineOpen(false);
                setManualCustomerError('');
              }} style={styles.dialogPrimary}>
                <Text style={styles.dialogPrimaryText}>Use customer</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(success)} transparent animationType="fade" onRequestClose={() => setSuccess(null)}>
        <View style={styles.modalBackdrop}><View style={styles.dialog}><Text style={styles.successTitle}>Order placed</Text><Text style={styles.successNo}>{success?.orderNo}</Text>{success?.warning ? <Text style={styles.warning}>{success.warning}</Text> : null}<Pressable onPress={() => { const orderNo = success?.orderNo; setSuccess(null); if (orderNo) router.replace('/orders'); }} style={styles.dialogPrimary}><Text style={styles.dialogPrimaryText}>Done</Text></Pressable></View></View>
      </Modal>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) { return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{children}</View>; }
function Label({ text }: { text: string }) { return <Text style={styles.label}>{text}</Text>; }
function ChipRow({ values, selected, onSelect, disabled = false }: { values: string[]; selected: string; onSelect: (value: string) => void; disabled?: boolean }) { return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{values.map((value) => <Pressable key={value} disabled={disabled} onPress={() => onSelect(value)} style={[styles.chip, selected === value && styles.chipActive, disabled && styles.disabled]}><Text style={[styles.chipText, selected === value && styles.chipTextActive]}>{value}</Text></Pressable>)}</ScrollView>; }
function Mini({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) { return <View style={[styles.mini, wide && styles.miniWide]}><Text style={styles.miniLabel}>{label}</Text><Text numberOfLines={wide ? 2 : 1} style={styles.miniValue}>{value}</Text></View>; }

const styles = StyleSheet.create({
  headerShell: { paddingHorizontal: 12, backgroundColor: '#082B5B' },
  orderBackdrop: { flex: 1, backgroundColor: '#FFFFFF' },
  safe: { flex: 1, backgroundColor: colors.background }, flex: { flex: 1 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.background }, content: { flexGrow: 1, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 8, gap: 12 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, minHeight: 27 }, subtitleRight: { flexShrink: 1, textAlign: 'right', color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  back: { alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' }, backText: { color: colors.blue, fontSize: 14, fontWeight: '800' }, title: { color: '#082B5B', fontSize: 19, fontWeight: '900' }, subtitle: { color: colors.textMuted, fontSize: 10, marginTop: 1 },
  section: { gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, sectionTitle: { color: colors.text, fontSize: 12, fontWeight: '900' }, label: { color: colors.textMuted, fontSize: 9, fontWeight: '800', marginTop: 3, marginBottom: 3, textTransform: 'uppercase' },
  machineTypeRow: { flexDirection: 'row', gap: 6 }, machineTypeChip: { flex: 1, minWidth: 0, minHeight: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted }, chips: { gap: 5, paddingRight: 5 }, chip: { minHeight: 34, minWidth: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted }, chipActive: { borderColor: '#198562', borderWidth: 2, backgroundColor: '#FFFFFF' }, chipText: { color: colors.text, fontSize: 12, fontWeight: '800' }, chipTextActive: { color: '#198562' }, disabled: { opacity: 0.45 },
  input: { minHeight: 43, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff', paddingHorizontal: 10, color: colors.text, fontSize: 12 }, inputActionRow: { flexDirection: 'row', gap: 6 }, lookupButton: { width: 65, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.navy }, lookupText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  readOnly: { minHeight: 43, justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceMuted, paddingHorizontal: 10 }, readOnlyValue: { color: colors.text, fontSize: 12, fontWeight: '700' }, placeholder: { color: colors.textMuted, fontSize: 11 }, select: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, backgroundColor: '#fff' }, selectValue: { color: colors.text, fontSize: 13, fontWeight: '700' }, selectText: { flexShrink: 1 },
  partsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }, addPartButton: { minHeight: 36, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 2, borderColor: '#16835D', backgroundColor: '#FFFFFF' }, addPartButtonText: { color: '#16835D', fontSize: 14, fontWeight: '900' }, partCard: { gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, partTop: { flexDirection: 'row', justifyContent: 'space-between' }, partIndex: { color: colors.navy, fontSize: 12, fontWeight: '900' }, remove: { color: colors.danger, fontSize: 11, fontWeight: '800' },
  twoColumns: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' }, column: { flex: 1, minWidth: 0 }, quantityRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' }, quantityInput: { flex: 1, minWidth: 0 }, lineValueBox: { flex: 1, minHeight: 38, paddingVertical: 3, alignItems: 'flex-end', justifyContent: 'center' },
  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, mini: { flexGrow: 1, flexBasis: '21%', minHeight: 48, padding: 8, borderRadius: 8, backgroundColor: colors.surfaceMuted }, miniWide: { width: '100%' }, miniLabel: { color: colors.textMuted, fontSize: 8, fontWeight: '700' }, miniValue: { color: colors.text, fontSize: 11, fontWeight: '800', marginTop: 3 }, lineTotal: { flexDirection: 'row', justifyContent: 'space-between' }, lineTotalLabel: { color: colors.textMuted, fontSize: 11 }, lineTotalValue: { color: colors.text, fontSize: 13, fontWeight: '900' },
  message: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.dangerSoft }, messageText: { color: colors.danger, fontSize: 12, lineHeight: 18 }, summaryRow: { flexDirection: 'row', marginTop: 8 }, totalCard: { flex: 1, minWidth: 0, minHeight: 50, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, borderRadius: radius.lg, backgroundColor: '#5A9CD3' }, totalLabel: { flexShrink: 1, color: '#FFFFFF', fontSize: 12, fontWeight: '800' }, totalValue: { flexShrink: 0, marginLeft: 6, textAlign: 'right', color: '#FFFFFF', fontSize: 17, fontWeight: '900' }, addPartCard: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, backgroundColor: '#5A9CD3' }, addPartCardText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' }, actionRow: { flexDirection: 'row', gap: 6 }, cancelOrder: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: '#B7C7D9', backgroundColor: '#FFFFFF' }, cancelOrderText: { color: colors.navy, fontSize: 14, fontWeight: '900' }, submit: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.navy }, submitText: { color: '#fff', fontSize: 15, fontWeight: '900' }, pressed: { opacity: 0.75 },
  bottomNav: { minHeight: 58, flexDirection: 'row', backgroundColor: '#082B5B', paddingTop: 5, paddingBottom: 4 }, navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }, navText: { color: '#AEC2DC', fontSize: 9, fontWeight: '800' },
  errorBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(9, 26, 49, 0.5)', paddingHorizontal: 26 },
  errorDialog: { width: '100%', maxWidth: 340, padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', gap: 9 },
  errorHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  errorTitle: { color: colors.navy, fontSize: 15, fontWeight: '900' },
  errorBodyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  errorDetail: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 17 },
  errorDismiss: { minWidth: 56, minHeight: 34, paddingHorizontal: 12, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy },
  errorDismissText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(2,6,23,0.65)' }, sheet: { maxHeight: '70%', padding: spacing.lg, gap: spacing.sm, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.surface }, sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '900', marginBottom: spacing.sm }, sheetRow: { minHeight: 58, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, sheetRowTitle: { color: colors.text, fontSize: 14, fontWeight: '800' }, sheetRowMeta: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  machineModalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(2,6,23,0.65)', padding: 20 },
  machineDialog: { width: '100%', maxWidth: 380, alignSelf: 'center', padding: 18, gap: 10, borderRadius: radius.xl, backgroundColor: colors.surface },
  machineActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginTop: 4 },
  machineCancel: { minHeight: 46, minWidth: 86, alignItems: 'center', justifyContent: 'center' },
  machineFieldError: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  dialog: { margin: spacing.xl, padding: spacing.xl, gap: spacing.md, borderRadius: radius.xl, backgroundColor: colors.surface }, dialogText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 }, dialogActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.lg }, cancel: { color: colors.textMuted, fontSize: 13, fontWeight: '800' }, dialogPrimary: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.md, backgroundColor: colors.navy }, dialogPrimaryText: { color: '#fff', fontSize: 13, fontWeight: '900' }, successTitle: { color: colors.success, fontSize: 18, fontWeight: '900' }, successNo: { color: colors.text, fontSize: 22, fontWeight: '900' }, warning: { color: colors.warning, fontSize: 11, lineHeight: 17 }, error: { color: colors.danger, fontSize: 13 }, link: { color: colors.blue, fontSize: 13, fontWeight: '800' },
});
