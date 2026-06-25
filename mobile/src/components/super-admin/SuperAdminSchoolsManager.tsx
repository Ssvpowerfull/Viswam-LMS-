import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton, SaField, SaLocationFields, SaMessage, SectionTitle } from '@/src/components/super-admin/form-ui';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { SchoolProductAssignmentNative } from '@/src/components/super-admin/SchoolProductAssignmentNative';
import {
  applyDefaultStrengthToRows,
  deriveProductsFromAssignments,
  newProductAssignmentRow,
  normalizeAssignmentsFromApi,
  type ProductAssignmentRow,
} from '@/src/lib/school-product-assignments';
import {
  createSchoolAdmin,
  deleteSchoolAdmin,
  fetchSchoolAdmins,
  resetSchoolAdminPassword,
  updateSchoolAdmin,
  type SchoolAdmin,
} from '@/src/lib/super-admin/admins';
import { ResetPasswordModalNative } from '@/src/components/super-admin/ResetPasswordModalNative';
import { AbacusCategoryLevelFieldsNative } from '@/src/components/super-admin/AbacusCategoryLevelFieldsNative';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import {
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  upsertAbacusSchoolForLmsAdmin,
} from '@/src/lib/abacus/admin';
import {
  buildAbacusProductAssignment,
  filterBookProducts,
  findAbacusProductCode,
  isAbacusProductRef,
  schoolHasAbacusProduct,
} from '@/src/lib/school-abacus';
import {
  MEDIUM_OPTIONS,
  SCHOOL_TYPE_OPTIONS,
  getDistrictsForState,
  resolveDistrictValue,
  splitDistrictForEdit,
} from '@/src/lib/school-form-options';
import { formatPhoneInputValue, isValidOptionalPhoneTenDigits } from '@/src/lib/phone';
import { colors, radius, spacing } from '@/src/theme';
import { mergeListOnRefresh } from '@/src/lib/super-admin/product-code';
import {
  downloadSchoolCsvTemplate,
  pickAndUploadSchoolsCsv,
  SCHOOL_CSV_HEADERS,
} from '@/src/lib/super-admin/school-csv';
import { resetSchoolOttQuota } from '@/src/lib/super-admin/ott';

export function SuperAdminSchoolsManager() {
  const router = useRouter();
  const [bootLoading, setBootLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [schools, setSchools] = useState<SchoolAdmin[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [resetAdmin, setResetAdmin] = useState<SchoolAdmin | null>(null);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [secondaryContactPerson, setSecondaryContactPerson] = useState('');
  const [secondaryContactPhone, setSecondaryContactPhone] = useState('');
  const [doorNo, setDoorNo] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [customDistrict, setCustomDistrict] = useState('');
  const [state, setState] = useState('');
  const [pin, setPin] = useState('');
  const [medium, setMedium] = useState('');
  const [classesFrom, setClassesFrom] = useState('');
  const [classesTo, setClassesTo] = useState('');
  const [totalStrength, setTotalStrength] = useState('');
  const [schoolType, setSchoolType] = useState('');
  const [productAssignmentRows, setProductAssignmentRows] = useState<ProductAssignmentRow[]>([
    newProductAssignmentRow(),
  ]);
  const [isActive, setIsActive] = useState(true);
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [abacusEnabled, setAbacusEnabled] = useState(false);
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');
  const [abacusCatalog, setAbacusCatalog] = useState<{ name: string; levels: string[] }[]>([]);

  const bookProducts = useMemo(() => filterBookProducts(products), [products]);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (silent) setRefreshing(true);
    else setBootLoading(true);
    try {
      const [admins, prods] = await Promise.all([fetchSchoolAdmins(), fetchProducts()]);
      setSchools((prev) => mergeListOnRefresh(prev, admins, silent));
      if (prods.length) setProducts(prods);
    } finally {
      setBootLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    fetchAbacusCatalog()
      .then(setAbacusCatalog)
      .catch(() => setAbacusCatalog([]));
  }, [load]);

  const resetForm = () => {
    setName('');
    setUsername('');
    setPassword('');
    setSchoolName('');
    setSchoolCode('');
    setContactPerson('');
    setPhone('');
    setSecondaryContactPerson('');
    setSecondaryContactPhone('');
    setDoorNo('');
    setStreet('');
    setArea('');
    setCity('');
    setDistrict('');
    setCustomDistrict('');
    setState('');
    setPin('');
    setMedium('');
    setClassesFrom('');
    setClassesTo('');
    setTotalStrength('');
    setSchoolType('');
    setProductAssignmentRows([newProductAssignmentRow()]);
    setIsActive(true);
    setAbacusEnabled(false);
    setAbacusCategory('');
    setAbacusLevel('');
    setShowPassword(false);
    setEditId(null);
    setShowForm(false);
  };

  const startEdit = (s: SchoolAdmin) => {
    const sd = s.schoolDetails || {};
    setEditId(s._id);
    setShowForm(true);
    setName(s.name || '');
    setUsername(s.username || '');
    setPassword('');
    setSchoolName(s.schoolName || '');
    setSchoolCode(s.schoolCode || '');
    setContactPerson(s.contactPerson || '');
    setPhone(s.phone || '');
    setSecondaryContactPerson(s.secondaryContactPerson || '');
    setSecondaryContactPhone(s.secondaryContactPhone || '');
    setDoorNo(sd.doorNo || '');
    setStreet(sd.street || '');
    setArea(sd.area || '');
    setCity(s.city || sd.city || '');
    const savedState = s.state || sd.state || '';
    setState(savedState);
    const { district: d, customDistrict: cd } = splitDistrictForEdit(
      savedState,
      s.district || sd.district || '',
    );
    setDistrict(d);
    setCustomDistrict(cd);
    setPin(s.pin || '');
    setMedium(sd.medium || '');
    setClassesFrom(sd.classesFrom || '');
    setClassesTo(sd.classesTo || '');
    setTotalStrength(sd.totalStrength || '');
    setSchoolType(sd.schoolType || '');
    setProductAssignmentRows(
      normalizeAssignmentsFromApi(
        s.productAssignments as ProductAssignmentRow[] | undefined,
        s.productCodes,
        products,
      ).filter((row) => !isAbacusProductRef(row.productCode)),
    );
    setIsActive(s.status !== 'inactive' && s.isActive !== false);
    const hasAbacus = schoolHasAbacusProduct(s.productCodes);
    setAbacusEnabled(hasAbacus);
    if (hasAbacus && s._id) {
      fetchAbacusSchoolByLmsAdmin(s._id)
        .then((linked) => {
          setAbacusCategory(linked?.category || '');
          setAbacusLevel(linked?.level || '');
        })
        .catch(() => {
          setAbacusCategory('');
          setAbacusLevel('');
        });
    } else {
      setAbacusCategory('');
      setAbacusLevel('');
    }
  };

  const resolveAssignmentRows = (): ProductAssignmentRow[] => {
    let rows = applyDefaultStrengthToRows(productAssignmentRows, totalStrength, 'empty');
    if (
      !deriveProductsFromAssignments(rows).validAssignments.length &&
      totalStrength.trim() &&
      Number(totalStrength) > 0
    ) {
      rows = applyDefaultStrengthToRows(productAssignmentRows, totalStrength, 'all');
    }
    return rows;
  };

  const resolvedDistrict = () => {
    if (getDistrictsForState(state).length) {
      return resolveDistrictValue(district, customDistrict);
    }
    return customDistrict.trim();
  };

  const buildPayload = (rows = resolveAssignmentRows()): Record<string, unknown> => {
    const districtValue = resolvedDistrict();
    let { productCodes, primaryProductCode, validAssignments } =
      deriveProductsFromAssignments(rows);

    if (abacusEnabled) {
      const abacusCode = findAbacusProductCode(products);
      const abacusRow = buildAbacusProductAssignment(
        products,
        Number(totalStrength) > 0 ? Number(totalStrength) : 40,
      );
      const withoutAbacus = validAssignments.filter((a) => !isAbacusProductRef(a.productCode));
      validAssignments = [...withoutAbacus, abacusRow];
      if (!productCodes.some((c) => isAbacusProductRef(c))) {
        productCodes = [...productCodes, abacusCode];
      }
      if (!primaryProductCode) {
        primaryProductCode = productCodes[0] || abacusCode;
      }
    } else {
      validAssignments = validAssignments.filter((a) => !isAbacusProductRef(a.productCode));
      productCodes = productCodes.filter((c) => !isAbacusProductRef(c));
      if (primaryProductCode && isAbacusProductRef(primaryProductCode)) {
        primaryProductCode = productCodes[0] || '';
      }
    }

    return {
      name: name.trim(),
      username: username.trim(),
      schoolName: schoolName.trim(),
      schoolCode: schoolCode.trim().toUpperCase(),
      state: state.trim(),
      city: city.trim(),
      district: districtValue,
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      secondaryContactPerson: secondaryContactPerson.trim(),
      secondaryContactPhone: secondaryContactPhone.trim(),
      pin: pin.trim(),
      primaryProductCode: primaryProductCode,
      productCodes,
      productAssignments: validAssignments,
      isActive,
      status: isActive ? 'active' : 'inactive',
      schoolDetails: {
        city: city.trim(),
        district: districtValue,
        state: state.trim(),
        doorNo: doorNo.trim(),
        street: street.trim(),
        area: area.trim(),
        medium: medium.trim(),
        classesFrom: classesFrom.trim(),
        classesTo: classesTo.trim(),
        totalStrength: totalStrength.trim(),
        schoolType: schoolType.trim(),
      },
      ...(password.trim() ? { password: password.trim() } : {}),
    };
  };

  const handleSave = async () => {
    if (!name.trim() || !username.trim() || !schoolName.trim() || !schoolCode.trim()) {
      setMsg('Admin name, username, school name, and school code are required');
      return;
    }
    if (!city.trim() || !resolvedDistrict() || !state.trim()) {
      setMsg('Fill in State, District, and City under Location (required)');
      return;
    }
    if (!editId && !password.trim()) {
      setMsg('Password required for new school');
      return;
    }
    if (!isValidOptionalPhoneTenDigits(phone) || !isValidOptionalPhoneTenDigits(secondaryContactPhone)) {
      setMsg('Phone numbers must be 10 digits or empty');
      return;
    }
    if (abacusEnabled && (!abacusCategory || !abacusLevel)) {
      setMsg('Select Abacus category and level');
      return;
    }
    let rowsWithDefaults = resolveAssignmentRows();
    const bookAssignments = deriveProductsFromAssignments(rowsWithDefaults).validAssignments.filter(
      (a) => !isAbacusProductRef(a.productCode),
    );
    if (!abacusEnabled && !bookAssignments.length) {
      setMsg(
        'Select at least one book product and enter max students per class (or set default max students)',
      );
      return;
    }
    setProductAssignmentRows(rowsWithDefaults);
    setSaving(true);
    setMsg('');
    const payload = buildPayload(rowsWithDefaults);
    const res = editId
      ? await updateSchoolAdmin(editId, payload)
      : await createSchoolAdmin(payload);
    setSaving(false);
    if (res.ok) {
      let adminId =
        editId ||
        res.data?.id ||
        res.data?._id;
      if (!adminId && abacusEnabled) {
        const refreshed = await fetchSchoolAdmins();
        const created = refreshed.find(
          (a) => a.username?.trim().toLowerCase() === username.trim().toLowerCase(),
        );
        adminId = created?._id;
      }
      if (abacusEnabled && adminId) {
        try {
          await upsertAbacusSchoolForLmsAdmin(adminId, {
            category: abacusCategory,
            level: abacusLevel,
          });
        } catch (abacusErr) {
          setMsg(
            editId
              ? 'School updated — Abacus setup failed: '
              : 'School created — Abacus setup failed: ' +
                (abacusErr instanceof Error ? abacusErr.message : 'try again from school menu'),
          );
          resetForm();
          await load({ silent: true });
          return;
        }
      }
      setMsg(editId ? 'School updated' : 'School created');
      resetForm();
      await load({ silent: true });
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const handleDelete = (s: SchoolAdmin) => {
    Alert.alert('Delete school', `Remove ${s.schoolName || s.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res = await deleteSchoolAdmin(s._id);
            if (res.ok) await load({ silent: true });
            setMsg(res.ok ? 'Deleted' : res.message || 'Delete failed');
          })();
        },
      },
    ]);
  };

  const openSchoolMenu = (s: SchoolAdmin) => {
    const label = s.schoolName || s.name || 'School';
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [
      {
        text: 'Open workspace',
        onPress: () => router.push(`/super-admin/schools/${s._id}` as '/super-admin/schools'),
      },
      { text: 'Edit school', onPress: () => startEdit(s) },
      { text: 'Reset password', onPress: () => setResetAdmin(s) },
    ];
    if (s.schoolId) {
      options.push({
        text: 'OTT analytics',
        onPress: () =>
          router.push({
            pathname: '/super-admin/analytics/[schoolId]',
            params: { schoolId: s.schoolId!, schoolName: label },
          }),
      });
      options.push({
        text: 'Reset OTT quota',
        style: 'destructive',
        onPress: () => handleResetQuota(s),
      });
    }
    options.push({
      text: 'Delete school',
      style: 'destructive',
      onPress: () => handleDelete(s),
    });
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(label, 'Choose an action', options);
  };

  const handleResetQuota = (s: SchoolAdmin) => {
    const schoolId = s.schoolId;
    if (!schoolId) {
      setMsg('School id missing — cannot reset quota');
      return;
    }
    Alert.alert(
      'Reset OTT quota?',
      `Clears counted OTT downloads for ${s.schoolName || s.name || 'this school'} this month. Are you sure?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset quota',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const res = await resetSchoolOttQuota(schoolId);
              setMsg(res.ok ? res.message || 'Quota reset' : res.message || 'Reset failed');
            })();
          },
        },
      ],
    );
  };

  const pickBulkCsv = async () => {
    setSaving(true);
    setMsg('');
    try {
      const { canceled, result } = await pickAndUploadSchoolsCsv();
      if (canceled) {
        setMsg('No file selected');
        return;
      }
      await load({ silent: true });
      const errCount = result?.errors?.length || 0;
      setMsg(
        `Imported ${result?.created ?? 0} of ${result?.totalRows ?? 0} school(s)${errCount ? ` · ${errCount} row error(s)` : ''}`,
      );
      if (!errCount || (result?.created ?? 0) > 0) setShowBulkUpload(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'CSV upload failed');
    } finally {
      setSaving(false);
    }
  };

  if (bootLoading) return <LoadingView label="Loading schools…" />;

  return (
    <View style={styles.wrap}>
      {refreshing ? <Text style={styles.refreshHint}>Refreshing…</Text> : null}
      <SaMessage
        text={msg}
        type={
          msg.includes('fail') || msg.includes('required') || msg.includes('error') || msg.includes('rejected')
            ? 'error'
            : 'ok'
        }
      />
      {!showForm && !showBulkUpload ? (
        <View style={styles.topActions}>
          <Pressable style={styles.primaryPill} onPress={() => setShowForm(true)}>
            <Ionicons name="add-circle-outline" size={20} color="#fff" />
            <Text style={styles.primaryPillText}>Add school</Text>
          </Pressable>
          <Pressable style={styles.secondaryPill} onPress={() => setShowBulkUpload(true)}>
            <Ionicons name="document-text-outline" size={18} color={colors.navy} />
            <Text style={styles.secondaryPillText}>Bulk CSV</Text>
          </Pressable>
        </View>
      ) : showBulkUpload ? (
        <SaPanel title="Bulk CSV upload">
          <Text style={styles.hint}>
            Download the template, fill one row per school, then upload the file here.
          </Text>
          <Text style={styles.miniLabel}>Required columns</Text>
          <Text style={styles.csvHeaders}>{SCHOOL_CSV_HEADERS}</Text>
          <SaButton
            label="Download template"
            onPress={() => {
              void downloadSchoolCsvTemplate()
                .then(() =>
                  setMsg(
                    Platform.OS === 'android'
                      ? 'Template saved to Downloads'
                      : 'Template ready — save to Files',
                  ),
                )
                .catch((err) =>
                  setMsg(err instanceof Error ? err.message : 'Download failed'),
                );
            }}
            variant="outline"
          />
          <SaButton
            label="Choose CSV / Excel file"
            onPress={() => void pickBulkCsv()}
            loading={saving}
          />
          <SaButton label="Cancel" onPress={() => setShowBulkUpload(false)} variant="outline" />
        </SaPanel>
      ) : (
        <SaPanel title={editId ? 'Edit school' : 'New school'}>
          <Text style={styles.sectionHead}>Administrator</Text>
          <SaField label="Admin name *" value={name} onChangeText={setName} />
          <SaField
            label="Username (login) *"
            value={username}
            onChangeText={setUsername}
            placeholder="Enter username"
            autoCapitalize="none"
          />
          <SaField
            label={editId ? 'New password (optional)' : 'Password *'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
          />
          <SaButton
            label={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword((p) => !p)}
            variant="outline"
          />
          <SaField label="Primary contact name" value={contactPerson} onChangeText={setContactPerson} />
          <SaField
            label="Primary contact number"
            value={phone}
            onChangeText={(v) => setPhone(formatPhoneInputValue(v))}
            keyboardType="numeric"
            placeholder="10-digit mobile"
          />
          <SaField
            label="Secondary contact name"
            value={secondaryContactPerson}
            onChangeText={setSecondaryContactPerson}
          />
          <SaField
            label="Secondary contact number"
            value={secondaryContactPhone}
            onChangeText={(v) => setSecondaryContactPhone(formatPhoneInputValue(v))}
            keyboardType="numeric"
            placeholder="10-digit mobile"
          />

          <Text style={styles.sectionHead}>School information</Text>
          <SaField label="School name *" value={schoolName} onChangeText={setSchoolName} />
          <SaField
            label="School code *"
            value={schoolCode}
            onChangeText={setSchoolCode}
            placeholder="e.g. ABC_HIGH_SCHOOL"
          />

          <SaLocationFields
            state={state}
            onStateChange={setState}
            district={district}
            onDistrictChange={setDistrict}
            customDistrict={customDistrict}
            onCustomDistrictChange={setCustomDistrict}
            city={city}
            onCityChange={setCity}
          />

          <Text style={styles.sectionHead}>Address (optional)</Text>
          <SaField label="Door / plot no." value={doorNo} onChangeText={setDoorNo} />
          <SaField label="Street" value={street} onChangeText={setStreet} />
          <SaField label="Area / locality" value={area} onChangeText={setArea} />
          <SaField label="Pincode" value={pin} onChangeText={setPin} keyboardType="numeric" />
          <OttFilterDropdown
            label="Medium"
            value={medium || '__none__'}
            options={[
              { value: '__none__', label: 'Select medium' },
              ...MEDIUM_OPTIONS.map((m) => ({ value: m, label: m })),
            ]}
            onChange={(v) => setMedium(v === '__none__' ? '' : v)}
          />
          <SaField label="Classes from" value={classesFrom} onChangeText={setClassesFrom} placeholder="e.g. 6" />
          <SaField label="Classes to" value={classesTo} onChangeText={setClassesTo} placeholder="e.g. 10" />
          <OttFilterDropdown
            label="School type"
            value={schoolType || '__none__'}
            options={[
              { value: '__none__', label: 'Select school type' },
              ...SCHOOL_TYPE_OPTIONS.map((t) => ({ value: t, label: t })),
            ]}
            onChange={(v) => setSchoolType(v === '__none__' ? '' : v)}
          />

          <View style={[styles.switchRow, styles.portalSwitchRow]}>
            <View style={styles.portalSwitchText}>
              <Text style={styles.switchLabel}>Abacus portal</Text>
              <Text style={styles.hint}>
                Optional. Separate from book products. Teachers and students sign in with their LMS usernames.
              </Text>
            </View>
            <Switch
              value={abacusEnabled}
              onValueChange={(on) => {
                setAbacusEnabled(on);
                if (!on) {
                  setAbacusCategory('');
                  setAbacusLevel('');
                }
              }}
              trackColor={{ false: colors.border, true: '#f59e0b' }}
              thumbColor={abacusEnabled ? '#fff' : '#f4f4f5'}
            />
          </View>
          {abacusEnabled ? (
            <View style={styles.abacusPanel}>
              <AbacusCategoryLevelFieldsNative
                catalog={abacusCatalog}
                category={abacusCategory}
                level={abacusLevel}
                onCategoryChange={setAbacusCategory}
                onLevelChange={setAbacusLevel}
              />
            </View>
          ) : null}

          {bookProducts.length ? (
            <>
              <Text style={styles.sectionHead}>Products & student strength *</Text>
              <SaField
                label="Default max students (optional)"
                value={totalStrength}
                onChangeText={(v) => {
                  const digits = v.replace(/\D/g, '');
                  setTotalStrength(digits);
                  if (digits && Number(digits) > 0) {
                    setProductAssignmentRows((rows) =>
                      applyDefaultStrengthToRows(rows, digits, 'empty'),
                    );
                  }
                }}
                keyboardType="numeric"
                placeholder="e.g. 40 — fills empty class slots"
              />
              <SaButton
                label="Apply to all class slots"
                variant="outline"
                disabled={!totalStrength.trim() || Number(totalStrength) <= 0}
                onPress={() =>
                  setProductAssignmentRows((rows) =>
                    applyDefaultStrengthToRows(rows, totalStrength, 'all'),
                  )
                }
              />
              <Text style={styles.hint}>
                Enter a default count, then pick products — or tap Apply to fill every class/level
                slot at once.
              </Text>
              <SchoolProductAssignmentNative
                rows={productAssignmentRows}
                onChange={setProductAssignmentRows}
                catalogProducts={bookProducts}
                defaultMaxStrength={totalStrength}
              />
            </>
          ) : (
            <Text style={styles.hint}>Add book products in Product catalog before creating a school.</Text>
          )}

          {editId ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>School active</Text>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
                trackColor={{ false: colors.border, true: colors.emerald }}
              />
            </View>
          ) : null}

          <SaButton label="Save school" onPress={() => void handleSave()} loading={saving} />
          <SaButton label="Cancel" onPress={resetForm} variant="outline" />
        </SaPanel>
      )}

      <SectionTitle>Schools ({schools.length})</SectionTitle>
      {schools.map((s) => {
        const active = s.status !== 'inactive' && s.isActive !== false;
        const location = [s.city, s.district, s.state].filter(Boolean).join(' · ');
        return (
          <Pressable
            key={s._id}
            style={styles.schoolCard}
            onPress={() => router.push(`/super-admin/schools/${s._id}` as '/super-admin/schools')}
          >
            <View style={styles.schoolCardTop}>
              <View style={styles.schoolAvatar}>
                <Ionicons name="business-outline" size={22} color={colors.navy} />
              </View>
              <View style={styles.schoolInfo}>
                <Text style={styles.title} numberOfLines={2}>
                  {s.schoolName || s.name}
                </Text>
                <Text style={styles.sub}>{s.username || s.email || 'No username'}</Text>
                <Text style={styles.loc} numberOfLines={1}>
                  {location || 'Location not set'}
                </Text>
              </View>
              <Pressable
                style={styles.menuBtn}
                onPress={(e) => {
                  e.stopPropagation?.();
                  openSchoolMenu(s);
                }}
                hitSlop={10}
              >
                <Ionicons name="ellipsis-vertical" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            <View style={styles.schoolMeta}>
              <View style={[styles.statusPill, !active && styles.statusPillInactive]}>
                <Text style={[styles.statusText, !active && styles.statusTextInactive]}>
                  {s.status || 'active'}
                </Text>
              </View>
              {s.createdBySuperAdminUsername ? (
                <Text style={styles.audit}>Added by {s.createdBySuperAdminUsername}</Text>
              ) : null}
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
          </Pressable>
        );
      })}
      {!schools.length ? <Text style={styles.empty}>No schools yet.</Text> : null}

      <ResetPasswordModalNative
        visible={!!resetAdmin}
        title="Reset admin password"
        subtitle={resetAdmin?.schoolName || resetAdmin?.name}
        onClose={() => setResetAdmin(null)}
        onSubmit={async (password) => {
          if (!resetAdmin) return { ok: false, message: 'No admin selected' };
          const res = await resetSchoolAdminPassword(resetAdmin._id, password);
          if (res.ok) setMsg('Admin password reset');
          return res;
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  topActions: { flexDirection: 'row', gap: 10, marginBottom: spacing.sm },
  primaryPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.navy,
    borderRadius: 14,
    paddingVertical: 14,
  },
  primaryPillText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  secondaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  secondaryPillText: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  csvHeaders: {
    fontSize: 10,
    color: colors.textMuted,
    lineHeight: 14,
    marginBottom: spacing.sm,
    fontFamily: 'monospace',
  },
  refreshHint: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginBottom: 4 },
  sectionHead: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
  hint: { fontSize: 12, color: colors.textMuted, marginBottom: 6, lineHeight: 17 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginTop: 4,
  },
  abacusSwitchRow: {
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    marginTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  portalSwitchRow: {
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    marginTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  abacusSwitchText: { flex: 1, minWidth: 0 },
  portalSwitchText: { flex: 1, minWidth: 0 },
  abacusPanel: {
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#fcd34d',
    backgroundColor: '#fffbeb',
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  schoolCard: {
    marginBottom: 10,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  schoolCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  schoolAvatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  schoolInfo: { flex: 1, minWidth: 0 },
  menuBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  schoolMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.surfaceMint,
  },
  statusPillInactive: { backgroundColor: '#fef2f2' },
  statusText: { fontSize: 11, fontWeight: '700', color: colors.emerald, textTransform: 'capitalize' },
  statusTextInactive: { color: colors.danger },
  title: { fontWeight: '800', color: colors.text, fontSize: 15, lineHeight: 20 },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 3 },
  loc: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  audit: { fontSize: 11, color: colors.textMuted, flex: 1 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
