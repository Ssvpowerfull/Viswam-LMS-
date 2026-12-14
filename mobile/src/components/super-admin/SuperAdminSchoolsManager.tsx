import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type ScrollView,
  type View as RNView,
} from 'react-native';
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
  prepareAssignmentRowsForSave,
  type ProductAssignmentRow,
} from '@/src/lib/school-product-assignments';
import {
  createSchoolAdmin,
  deleteSchoolAdmin,
  fetchSchoolAdmins,
  hydrateSchoolAdminsCache,
  resetSchoolAdminPassword,
  updateSchoolAdmin,
  type SchoolAdmin,
} from '@/src/lib/super-admin/admins';
import { ResetPasswordModalNative } from '@/src/components/super-admin/ResetPasswordModalNative';
import { AbacusCategoryLevelFieldsNative } from '@/src/components/super-admin/AbacusCategoryLevelFieldsNative';
import { fetchProducts, hydrateProductsCache, type Product } from '@/src/lib/super-admin/products';
import {
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  upsertAbacusSchoolForLmsAdmin,
  deleteAbacusSchool,
} from '@/src/lib/abacus/admin';
import {
  ABACUS_DEFAULT_MAX_STRENGTH,
  buildAbacusProductAssignment,
  defaultNonAbacusProduct,
  findAbacusProductCode,
  isAbacusProductRef,
  productAssignmentRowsIncludeAbacus,
  schoolHasAbacusProduct,
  stripAbacusAssignmentRows,
  upsertAbacusAssignmentRow,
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
import {
  isValidSchoolCodeInput,
  sanitizeSchoolCodeInput,
  validateSchoolCoreFields,
  type SchoolValidationIssue,
} from '@/src/lib/school-form-validation';

/** Cards rendered per window - mounting hundreds at once blocks the JS thread. */
const SCHOOL_LIST_BATCH = 25;

export function SuperAdminSchoolsManager({
  formScrollRef,
}: {
  formScrollRef?: RefObject<ScrollView | null>;
}) {
  const router = useRouter();
  const [bootLoading, setBootLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [schools, setSchools] = useState<SchoolAdmin[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  // tone comes from the outcome, not from guessing at the message text (HUI-016)
  const [msg, setMsgText] = useState('');
  const [msgIsError, setMsgIsError] = useState(false);
  const setMsg = (text: string, isError = false) => {
    setMsgText(text);
    setMsgIsError(isError);
  };
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [resetAdmin, setResetAdmin] = useState<SchoolAdmin | null>(null);
  const [menuSchool, setMenuSchool] = useState<SchoolAdmin | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SchoolAdmin | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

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
  const sectionViewRefs = useRef<Partial<Record<SchoolValidationIssue['section'] | 'products', RNView | null>>>({});
  const saveLock = useRef(false);

  const scrollToSection = (section: SchoolValidationIssue['section'] | 'products') => {
    const target = sectionViewRefs.current[section];
    const scroll = formScrollRef?.current;
    if (!target || !scroll) return;
    target.measureInWindow((_x, y) => {
      scroll.getNativeScrollRef()?.measureInWindow((_sx, scrollY) => {
        scroll.scrollTo({ y: Math.max(0, y - scrollY - 72), animated: true });
      });
    });
  };

  const openAddForm = () => {
    resetForm();
    setShowForm(true);
  };

  const abacusCatalogProduct = useMemo(
    () => products.find((p) => isAbacusProductRef(p)),
    [products],
  );
  const formHasAbacus = useMemo(
    () =>
      abacusEnabled ||
      productAssignmentRowsIncludeAbacus(productAssignmentRows, products),
    [abacusEnabled, productAssignmentRows, products],
  );

  // Deferred query keeps typing responsive - filtering happens off the urgent render.
  const deferredQuery = useDeferredValue(searchQuery);
  const filteredSchools = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) => {
      const haystack = [
        s.schoolName,
        s.name,
        s.schoolCode,
        s.username,
        s.email,
        s.city,
        s.district,
        s.state,
        s.contactPerson,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [schools, deferredQuery]);

  // Mounting hundreds of cards at once freezes the JS thread - render in windows.
  const [visibleCount, setVisibleCount] = useState(SCHOOL_LIST_BATCH);
  useEffect(() => {
    setVisibleCount(SCHOOL_LIST_BATCH);
  }, [deferredQuery]);
  const visibleSchools = useMemo(
    () => (filteredSchools.length > visibleCount ? filteredSchools.slice(0, visibleCount) : filteredSchools),
    [filteredSchools, visibleCount],
  );

  const [productsError, setProductsError] = useState('');
  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (silent) setRefreshing(true);
    else setBootLoading(true);
    try {
      // Cached seed → instant list; network refresh follows below.
      const [cachedAdmins, cachedProds] = await Promise.all([
        hydrateSchoolAdminsCache(),
        hydrateProductsCache(),
      ]);
      if (cachedAdmins?.length) {
        setSchools((prev) => (prev.length ? prev : cachedAdmins));
        setBootLoading(false);
      }
      if (cachedProds?.length) setProducts((prev) => (prev.length ? prev : cachedProds));

      const [admins, prods] = await Promise.all([
        fetchSchoolAdmins(),
        // a product failure must not hide the school list, and must not look like "no products" (HUI-096)
        fetchProducts({ includeInactive: true, strict: true }).then(
          (rows) => {
            setProductsError('');
            return rows;
          },
          (err: unknown) => {
            setProductsError(loadErrorMessage(err, 'products'));
            return [] as Product[];
          },
        ),
      ]);
      setSchools((prev) => mergeListOnRefresh(prev, admins, silent || !!cachedAdmins?.length));
      if (prods.length) setProducts(prods);
      setLoadError('');
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'schools'));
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
    setSchoolCode(
      s.schoolCode && isValidSchoolCodeInput(s.schoolCode)
        ? s.schoolCode
        : sanitizeSchoolCodeInput((s.schoolName || '').replace(/[^a-zA-Z0-9\s_-]/g, ' ')),
    );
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
      ),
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

  const resolveAssignmentRows = (): ProductAssignmentRow[] =>
    prepareAssignmentRowsForSave(productAssignmentRows, products, totalStrength);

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

    const hasAbacusRows = productAssignmentRowsIncludeAbacus(validAssignments, products);
    const abacusActive = abacusEnabled || hasAbacusRows;

    if (abacusActive && !hasAbacusRows) {
      const abacusCode = findAbacusProductCode(products);
      const abacusRow = buildAbacusProductAssignment(
        products,
        Number(totalStrength) > 0 ? Number(totalStrength) : ABACUS_DEFAULT_MAX_STRENGTH,
      );
      const withoutAbacus = validAssignments.filter((a) => !isAbacusProductRef(a.productCode));
      validAssignments = [...withoutAbacus, abacusRow];
      if (!productCodes.some((c) => isAbacusProductRef(c))) {
        productCodes = [...productCodes, abacusCode];
      }
      if (!primaryProductCode) {
        primaryProductCode = productCodes[0] || abacusCode;
      }
    } else if (!abacusActive) {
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
      schoolCode: sanitizeSchoolCodeInput(schoolCode),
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

  const completeCreateSuccess = async (adminId?: string, successMsg = 'School created') => {
    if (formHasAbacus && adminId) {
      try {
        await upsertAbacusSchoolForLmsAdmin(adminId, {
          category: abacusCategory,
          level: abacusLevel,
        });
      } catch (abacusErr) {
        setMsg(
          'School created - Abacus setup failed: ' +
            (abacusErr instanceof Error ? abacusErr.message : 'try again from school menu'),
          true,
        );
        resetForm();
        await load({ silent: true });
        return;
      }
    }
    setMsg(successMsg);
    resetForm();
    await load({ silent: true });
  };

  const handleSave = async () => {
    if (saving || saveLock.current) return;
    const districtValue = resolvedDistrict();
    const coreIssue = validateSchoolCoreFields({
      name,
      username,
      password,
      schoolName,
      schoolCode,
      state,
      city,
      district: districtValue,
      zone: area,
      requirePassword: !editId,
    });
    if (coreIssue) {
      setMsg(coreIssue.message, true);
      scrollToSection(coreIssue.section);
      return;
    }
    if (!isValidOptionalPhoneTenDigits(phone) || !isValidOptionalPhoneTenDigits(secondaryContactPhone)) {
      setMsg('Phone numbers must be 10 digits or empty', true);
      return;
    }
    if (formHasAbacus && (!abacusCategory || !abacusLevel)) {
      setMsg('Select Abacus category and level', true);
      return;
    }
    let rowsWithDefaults = resolveAssignmentRows();
    const { validAssignments: allAssignments } = deriveProductsFromAssignments(rowsWithDefaults);
    const abacusActive =
      abacusEnabled || productAssignmentRowsIncludeAbacus(allAssignments, products);
    if (!abacusActive && !allAssignments.length) {
      setMsg('Select at least one product (IIT, EEL, or Abacus), or enable Abacus portal.', true);
      scrollToSection('products');
      return;
    }
    setProductAssignmentRows(rowsWithDefaults);
    saveLock.current = true;
    setSaving(true);
    setMsg('');
    const payload = buildPayload(rowsWithDefaults);
    try {
      const res = editId
        ? await updateSchoolAdmin(editId, payload)
        : await createSchoolAdmin(payload);
      if (res.ok) {
        let adminId =
          editId ||
          res.data?.id ||
          res.data?._id;
        if (!adminId && formHasAbacus) {
          const refreshed = await fetchSchoolAdmins();
          const created = refreshed.find(
            (a) => a.username?.trim().toLowerCase() === username.trim().toLowerCase(),
          );
          adminId = created?._id;
        }
        if (editId) {
          if (formHasAbacus && adminId) {
            try {
              await upsertAbacusSchoolForLmsAdmin(adminId, {
                category: abacusCategory,
                level: abacusLevel,
              });
            } catch (abacusErr) {
              setMsg(
                'School updated - Abacus setup failed: ' +
                  (abacusErr instanceof Error ? abacusErr.message : 'try again from school menu'),
                true,
              );
              resetForm();
              await load({ silent: true });
              return;
            }
          } else if (adminId) {
            try {
              const linked = await fetchAbacusSchoolByLmsAdmin(adminId);
              if (linked?.id) await deleteAbacusSchool(linked.id);
            } catch {
              /* backend revoke on school product update is authoritative */
            }
          }
          setMsg('School updated');
          resetForm();
          await load({ silent: true });
        } else {
          if (!adminId) {
            const refreshed = await fetchSchoolAdmins();
            const created = refreshed.find(
              (a) => a.username?.trim().toLowerCase() === username.trim().toLowerCase(),
            );
            adminId = created?._id;
          }
          await completeCreateSuccess(adminId, 'School created');
        }
        return;
      }

      const errorMessage = res.message || 'Save failed';
      const duplicateField = String(res.duplicateField || '').toLowerCase();
      const duplicateCode =
        duplicateField === 'schoolcode' ||
        (/school code/i.test(errorMessage) && /already/i.test(errorMessage));
      const duplicateUsername =
        duplicateField === 'username' ||
        (/username/i.test(errorMessage) && /already/i.test(errorMessage));
      const duplicateReg =
        duplicateField === 'registrationnumber' ||
        (/registration number/i.test(errorMessage) && /already/i.test(errorMessage));

      if (!editId && (duplicateCode || duplicateUsername || duplicateReg)) {
        const refreshed = await fetchSchoolAdmins();
        const created = refreshed.find(
          (a) => a.username?.trim().toLowerCase() === username.trim().toLowerCase(),
        );
        if (created?._id) {
          await completeCreateSuccess(
            created._id,
            'School was created successfully (duplicate submit ignored).',
          );
          return;
        }
      }

      if (duplicateField === 'username' || duplicateUsername) {
        setMsg(
          res.duplicateValue
            ? `Username "${res.duplicateValue}" is already in use. Choose a different admin username.`
            : 'This admin username is already in use. Choose a different username.',
          true,
        );
        scrollToSection('admin');
        return;
      }
      if (duplicateField === 'schoolcode' || duplicateCode) {
        setMsg(
          res.duplicateValue
            ? `School code "${res.duplicateValue}" is already in use. Pick a different school code.`
            : 'This school code is already in use. Pick a different school code.',
          true,
        );
        scrollToSection('school');
        return;
      }
      if (duplicateField === 'registrationnumber' || duplicateReg) {
        setMsg(
          'Could not save school - server registration index conflict. Retry once; if it persists, update the API server.',
          true,
        );
        scrollToSection('admin');
        return;
      }

      setMsg(errorMessage, true);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed', true);
    } finally {
      setSaving(false);
      saveLock.current = false;
    }
  };

  const requestDelete = useCallback((s: SchoolAdmin) => {
    setMenuSchool(null);
    setConfirmDelete(s);
  }, []);

  const executeDelete = async () => {
    if (!confirmDelete?._id) return;
    const id = confirmDelete._id;
    const label = confirmDelete.schoolName || confirmDelete.name || 'School';
    setConfirmDelete(null);
    setDeletingId(id);
    setMsg('');
    try {
      const res = await deleteSchoolAdmin(id);
      if (res.ok) {
        setSchools((prev) => prev.filter((x) => x._id !== id));
        setMsg(`${label} deleted`);
      } else {
        setMsg(res.message || 'Delete failed', true);
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed', true);
    } finally {
      setDeletingId(null);
    }
  };

  const openSchoolMenu = useCallback((s: SchoolAdmin) => {
    setMenuSchool(s);
  }, []);

  const openSchoolWorkspace = useCallback(
    (s: SchoolAdmin) => {
      router.push(`/super-admin/schools/${s._id}` as '/super-admin/schools');
    },
    [router],
  );

  const closeSchoolMenu = () => setMenuSchool(null);

  const runMenuAction = (action: () => void) => {
    closeSchoolMenu();
    action();
  };

  const handleResetQuota = (s: SchoolAdmin) => {
    const schoolId = s.schoolId;
    if (!schoolId) {
      setMsg('School id missing - cannot reset quota', true);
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
              setMsg(res.ok ? res.message || 'Quota reset' : res.message || 'Reset failed', !res.ok);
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
        errCount > 0,
      );
      if (!errCount || (result?.created ?? 0) > 0) setShowBulkUpload(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'CSV upload failed', true);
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
          msgIsError ? 'error' : 'ok'
        }
      />
      {!showForm && !showBulkUpload ? (
        <View style={styles.topActions}>
          <Pressable style={styles.primaryPill} onPress={openAddForm}>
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
                      : 'Template ready - save to Files',
                  ),
                )
                .catch((err) =>
                  setMsg(err instanceof Error ? err.message : 'Download failed', true),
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
          <View
            ref={(node) => {
              sectionViewRefs.current.admin = node;
            }}
            collapsable={false}
          >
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
          </View>

          <View
            ref={(node) => {
              sectionViewRefs.current.school = node;
            }}
            collapsable={false}
          >
            <Text style={styles.sectionHead}>School information</Text>
            <SaField label="School name *" value={schoolName} onChangeText={setSchoolName} />
            <SaField
              label="School code *"
              value={schoolCode}
              onChangeText={(v) => setSchoolCode(sanitizeSchoolCodeInput(v))}
              placeholder="e.g. ABC_HIGH_SCHOOL"
            />
          </View>

          <View
            ref={(node) => {
              sectionViewRefs.current.location = node;
            }}
            collapsable={false}
          >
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
          </View>

          <Text style={styles.sectionHead}>Contact (optional)</Text>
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

          <Text style={styles.sectionHead}>Address (optional)</Text>
          <SaField label="Door / plot no." value={doorNo} onChangeText={setDoorNo} />
          <SaField label="Street" value={street} onChangeText={setStreet} />
          <SaField
            label="Zone *"
            value={area}
            onChangeText={setArea}
            placeholder="School zone, e.g. Kukatpally"
          />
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
                Enable for Abacus schools, or pick Abacus from Products below. Teachers and students sign in with LMS usernames.
              </Text>
              {abacusCatalogProduct ? (
                <Text style={styles.abacusCatalogHint}>
                  Catalog: {abacusCatalogProduct.name} ({abacusCatalogProduct.code})
                </Text>
              ) : (
                <Text style={styles.abacusCatalogHint}>
                  No Abacus product in catalog - create one in Products (name or code should include Abacus).
                </Text>
              )}
            </View>
            <Switch
              value={abacusEnabled}
              onValueChange={(on) => {
                setAbacusEnabled(on);
                if (on) {
                  setProductAssignmentRows((rows) =>
                    upsertAbacusAssignmentRow(rows, products, newProductAssignmentRow),
                  );
                } else {
                  const remaining = stripAbacusAssignmentRows(productAssignmentRows, products);
                  const product = defaultNonAbacusProduct(products);
                  setProductAssignmentRows(
                    remaining.length
                      ? remaining
                      : product
                        ? [newProductAssignmentRow(product.code, product)]
                        : [newProductAssignmentRow()],
                  );
                  setAbacusCategory('');
                  setAbacusLevel('');
                }
              }}
              trackColor={{ false: colors.border, true: '#f59e0b' }}
              thumbColor={abacusEnabled ? '#fff' : '#f4f4f5'}
            />
          </View>
          {formHasAbacus ? (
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

          {productsError ? <LoadErrorView message={productsError} onRetry={() => void load()} /> : null}
          {products.length ? (
            <View
              ref={(node) => {
                sectionViewRefs.current.products = node;
              }}
              collapsable={false}
            >
              <Text style={styles.sectionHead}>
                {formHasAbacus &&
                !productAssignmentRowsIncludeAbacus(productAssignmentRows, products)
                  ? 'Book products (optional)'
                  : 'Products & student strength *'}
              </Text>
              {formHasAbacus &&
              !productAssignmentRowsIncludeAbacus(productAssignmentRows, products) ? (
                <Text style={styles.hint}>
                  Abacus portal is on - add IIT / EEL only if this school also uses those books.
                </Text>
              ) : (
                <Text style={styles.hint}>
                  Choose IIT, EEL, Abacus, or any product from your catalog.
                </Text>
              )}
              <SaField
                label={
                  abacusEnabled
                    ? `Default max students (optional - Abacus classes get ${ABACUS_DEFAULT_MAX_STRENGTH} each if empty)`
                    : 'Default max students (optional)'
                }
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
                placeholder="e.g. 40 - fills empty class slots"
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
                Enter a default count, then pick products - or tap Apply to fill every class/level
                slot at once.
              </Text>
              <SchoolProductAssignmentNative
                rows={productAssignmentRows}
                onChange={(rows) => {
                  setProductAssignmentRows(rows);
                  if (productAssignmentRowsIncludeAbacus(rows, products)) {
                    setAbacusEnabled(true);
                  } else if (abacusEnabled) {
                    setAbacusEnabled(false);
                    setAbacusCategory('');
                    setAbacusLevel('');
                  }
                }}
                catalogProducts={products}
                defaultMaxStrength={totalStrength}
              />
            </View>
          ) : (
            <Text style={styles.hint}>Add products in Product catalog before creating a school.</Text>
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

      {!showForm && !showBulkUpload ? (
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by name, code, city, or login"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <SectionTitle>
        Schools (
        {searchQuery.trim() ? `${filteredSchools.length} of ${schools.length}` : schools.length})
      </SectionTitle>
      {visibleSchools.map((s) => (
        <SchoolCard
          key={s._id}
          school={s}
          deleting={deletingId === s._id}
          onOpen={openSchoolWorkspace}
          onDelete={requestDelete}
          onMenu={openSchoolMenu}
        />
      ))}
      {filteredSchools.length > visibleSchools.length ? (
        <Pressable
          style={styles.showMoreBtn}
          onPress={() => setVisibleCount((n) => n + SCHOOL_LIST_BATCH)}
        >
          <Text style={styles.showMoreText}>
            Show more ({filteredSchools.length - visibleSchools.length} remaining)
          </Text>
        </Pressable>
      ) : null}
      {loadError ? <LoadErrorView message={loadError} onRetry={() => void load()} /> : null}
      {!schools.length ? (
        loadError ? null : <Text style={styles.empty}>No schools yet.</Text>
      ) : !filteredSchools.length ? (
        <Text style={styles.empty}>No schools match your search.</Text>
      ) : null}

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

      <Modal
        visible={!!menuSchool}
        transparent
        animationType="slide"
        onRequestClose={closeSchoolMenu}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeSchoolMenu} />
          {menuSchool ? (
            <View style={styles.sheet}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle} numberOfLines={2}>
                {menuSchool.schoolName || menuSchool.name || 'School'}
              </Text>
              <Text style={styles.sheetSub}>
                Login · {menuSchool.username || menuSchool.email || 'No username'}
              </Text>
              <SchoolMenuItem
                icon="open-outline"
                label="Open workspace"
                onPress={() =>
                  runMenuAction(() =>
                    router.push(`/super-admin/schools/${menuSchool._id}` as '/super-admin/schools'),
                  )
                }
              />
              <SchoolMenuItem
                icon="create-outline"
                label="Edit school"
                onPress={() => runMenuAction(() => startEdit(menuSchool))}
              />
              <SchoolMenuItem
                icon="key-outline"
                label="Reset password"
                onPress={() => runMenuAction(() => setResetAdmin(menuSchool))}
              />
              {menuSchool.schoolId ? (
                <>
                  <SchoolMenuItem
                    icon="stats-chart-outline"
                    label="OTT analytics"
                    onPress={() =>
                      runMenuAction(() =>
                        router.push({
                          pathname: '/super-admin/analytics/[schoolId]',
                          params: {
                            schoolId: menuSchool.schoolId!,
                            schoolName: menuSchool.schoolName || menuSchool.name || 'School',
                          },
                        }),
                      )
                    }
                  />
                  <SchoolMenuItem
                    icon="refresh-outline"
                    label="Reset OTT quota"
                    onPress={() => runMenuAction(() => handleResetQuota(menuSchool))}
                  />
                </>
              ) : null}
              <SchoolMenuItem
                icon="trash-outline"
                label="Delete school"
                danger
                onPress={() => requestDelete(menuSchool)}
              />
              <Pressable style={styles.sheetCancel} onPress={closeSchoolMenu}>
                <Text style={styles.sheetCancelText}>Cancel</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>

      <Modal
        visible={!!confirmDelete}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDelete(null)}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Delete school?</Text>
            <Text style={styles.confirmBody}>
              Remove {confirmDelete?.schoolName || confirmDelete?.name || 'this school'} and all
              associated data? This cannot be undone.
            </Text>
            <View style={styles.confirmActions}>
              <SaButton
                label="Cancel"
                variant="outline"
                onPress={() => setConfirmDelete(null)}
              />
              <SaButton label="Delete" variant="danger" onPress={() => void executeDelete()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!deletingId} transparent animationType="fade">
        <View style={styles.deletingBackdrop}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.deletingText}>Deleting school…</Text>
        </View>
      </Modal>
    </View>
  );
}

const SchoolCard = memo(function SchoolCard({
  school: s,
  deleting,
  onOpen,
  onDelete,
  onMenu,
}: {
  school: SchoolAdmin;
  deleting: boolean;
  onOpen: (s: SchoolAdmin) => void;
  onDelete: (s: SchoolAdmin) => void;
  onMenu: (s: SchoolAdmin) => void;
}) {
  const active = s.status !== 'inactive' && s.isActive !== false;
  const location = [s.city, s.schoolDetails?.area, s.district, s.state].filter(Boolean).join(' · ');
  return (
    <View style={styles.schoolCard}>
      <View style={styles.schoolCardTop}>
        <Pressable style={styles.schoolCardMain} onPress={() => onOpen(s)}>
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
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
        <Pressable
          style={styles.deleteBtn}
          onPress={() => onDelete(s)}
          hitSlop={10}
          disabled={deleting}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${s.schoolName || s.name || 'school'}`}
        >
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
        </Pressable>
        <Pressable
          style={styles.menuBtn}
          onPress={() => onMenu(s)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="School actions"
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
      </View>
    </View>
  );
});

function SchoolMenuItem({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.sheetItem} onPress={onPress}>
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.navy} />
      <Text style={[styles.sheetItemText, danger && styles.sheetItemTextDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  showMoreBtn: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  showMoreText: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    marginBottom: spacing.sm,
  },
  searchIcon: { marginRight: 6 },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
  },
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
  abacusCatalogHint: { marginTop: 4, fontSize: 12, color: '#92400e', lineHeight: 17 },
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
  schoolCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  schoolCardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minWidth: 0,
  },
  schoolAvatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  schoolInfo: { flex: 1, minWidth: 0 },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
  },
  menuBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: spacing.md,
    paddingTop: 8,
    paddingBottom: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 4,
  },
  sheetSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetItemText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  sheetItemTextDanger: {
    color: colors.danger,
  },
  sheetCancel: {
    marginTop: spacing.sm,
    paddingVertical: 14,
    alignItems: 'center',
  },
  sheetCancelText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textMuted,
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  confirmBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  confirmBody: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  deletingBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  deletingText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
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
