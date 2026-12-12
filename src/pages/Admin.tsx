import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import {
  fetchSystemSettings,
  updateSystemSettings,
  isoToLocalInputValue,
  type SystemSettings,
} from '../services/systemSettings'
import type { Database } from '../types/database'

type SystemAuditLogRow = Database['public']['Tables']['system_audit_logs']['Row']
type AuthAuditLogRow = Database['public']['Tables']['auth_audit_logs']['Row']
type PayoutRow = Database['public']['Tables']['payouts']['Row']
type WalletRow = Database['public']['Tables']['wallets']['Row']
type ReferralRow = Database['public']['Tables']['referrals']['Row']
type MonetizationAuditLogRow = Database['public']['Tables']['monetization_audit_logs']['Row']
type WalletTransactionRow = Database['public']['Tables']['wallet_transactions']['Row']
type AdminNotificationRow = Database['public']['Tables']['admin_notifications']['Row']
type PartnerApplicationRow = Database['public']['Tables']['partner_applications']['Row']
type BulkSettlementBatchRow = Database['public']['Tables']['bulk_settlement_batches']['Row']
type NotificationTemplateRow = Database['public']['Tables']['notification_templates']['Row']
type AdminEmailLogRow = Database['public']['Tables']['admin_email_logs']['Row']

const ADMIN_PERMISSIONS_CATALOG = [
  {
    key: 'can_manage_pro' as const,
    title: 'Manage Student Pro Upgrades',
    description:
      'Allows upgrading individual students to Pro or revoking Pro status in User Management.',
    icon: '⭐',
  },
  {
    key: 'can_manage_monetization_invites' as const,
    title: 'Send Affiliate Invitations & Tier Offers',
    description:
      'Allows inviting Pro students into the referral program and sending custom reward tier offers.',
    icon: '📨',
  },
  {
    key: 'can_view_monetization' as const,
    title: 'View Monetization & Referral Reports',
    description:
      'Allows viewing affiliate balances, referral lists, and payout records (read-only unless payout approval is also turned on).',
    icon: '📊',
  },
  {
    key: 'can_process_payouts' as const,
    title: 'Approve & Send Affiliate Payouts',
    description:
      'Allows sending Paystack transfers, recording manual bank transfers with receipt IDs, and rejecting/refunding withdrawal requests.',
    icon: '⚡',
  },
  {
    key: 'can_manage_partners' as const,
    title: 'Approve Organizations & Bulk Coaching Batches',
    description:
      'Allows approving or rejecting Organization (Coaching Center) & Campus Creator applications, toggling Organization labels/modes, and approving Bulk Cash student upgrade batches.',
    icon: '🏫',
  },
  {
    key: 'can_manage_maintenance' as const,
    title: 'Control Site Maintenance Mode',
    description:
      'Allows turning site-wide maintenance mode on or off during technical updates.',
    icon: '🛠️',
  },
  {
    key: 'can_manage_notifications' as const,
    title: 'Manage Automated Notifications',
    description:
      'Allows editing automated user notification messages and turning notification triggers on or off. Enabled by default for admins; Super Admin can revoke it.',
    icon: '🔔',
  },
]

export interface Profile {
  id: string
  full_name: string | null
  email?: string | null
  avatar_url: string | null
  track: 'Science' | 'Arts' | 'Commercial'
  gender?: 'male' | 'female' | null
  role: 'student' | 'admin' | 'super_admin'
  tier?: 'free' | 'pro'
  is_pro?: boolean
  monetization_status?: 'none' | 'invited' | 'active' | 'declined'
  monetization_invited_at?: string | null
  referral_code?: string | null
  bank_name?: string | null
  bank_code?: string | null
  account_number?: string | null
  account_name?: string | null
  bank_details_updated_at?: string | null
  can_post_notices?: boolean
  can_manage_users?: boolean
  can_manage_questions?: boolean
  can_manage_pro?: boolean
  can_manage_monetization_invites?: boolean
  can_view_monetization?: boolean
  can_manage_maintenance?: boolean
  can_process_payouts?: boolean
  can_manage_partners?: boolean
  can_manage_notifications?: boolean
  account_label?: 'individual' | 'organization'
  partner_tier?: 'student' | 'creator' | 'coaching_center'
  organization_name?: string | null
  coaching_settlement_mode?: 'online_code' | 'bulk_cash' | 'both' | null
  custom_commission_rate?: number | null
  last_read_notices?: string | null
  created_at: string
}

export interface Subject {
  id: string
  name: string
  code: string
  icon?: string | null
  description?: string | null
  is_compulsory?: boolean
}

export interface Topic {
  id: string
  subject_id: string
  name: string
  code?: string | null
  description?: string | null
  created_at: string
  updated_at: string
}

export interface Question {
  id: string
  subject_id: string
  topic_id?: string | null
  subtopic_id?: string | null
  question_text: string
  option_a: string
  option_b: string
  option_c: string
  option_d: string
  correct_option: 'A' | 'B' | 'C' | 'D'
  explanation?: string | null
  exam_year?: number | null
  difficulty_level?: 'easy' | 'medium' | 'hard' | null
  image_url?: string | null
  created_at: string
  topic?: { id: string; name: string } | null
}

export interface CBTSettings {
  examDuration: number // in minutes
  passingThreshold: number // in %
  questionsPerSubject: number
  lastUpdated?: string
}

export interface ParsedCSVQuestion {
  rowNumber: number
  rawSubject: string
  subjectId: string | null
  subjectName: string
  rawTopic: string
  topicName: string
  topicId: string | null
  questionText: string
  optionA: string
  optionB: string
  optionC: string
  optionD: string
  correctOption: 'A' | 'B' | 'C' | 'D' | ''
  explanation: string
  examYear: number | null
  imageUrl: string | null
  isValid: boolean
  validationError?: string
}

export interface SupportTicketWithProfile {
  id: string
  user_id: string | null
  guest_name: string | null
  guest_email: string | null
  subject: string
  category: string
  status: 'open' | 'resolved'
  created_at: string
  updated_at: string
  candidate?: {
    full_name: string | null
    email?: string | null
    track?: string | null
    role?: string | null
  } | null
}

export interface AdminTicketMessage {
  id: string
  ticket_id: string
  sender_id: string | null
  sender_name: string | null
  message: string
  created_at: string
}

export interface Notice {
  id: string
  title: string
  content: string
  created_by: string | null
  created_at: string
  updated_at: string
}

type AdminTab = 'analytics' | 'questions' | 'support' | 'notices' | 'notifications' | 'users' | 'access' | 'settings' | 'monetization' | 'security'

export const Admin: React.FC = () => {
  // Navigation & Authentication
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('tab')
    if (
      t === 'monetization' ||
      t === 'security' ||
      t === 'settings' ||
      t === 'access' ||
      t === 'users' ||
      t === 'notices' ||
      t === 'notifications' ||
      t === 'support' ||
      t === 'questions'
    ) {
      return t
    }
    return 'analytics'
  })
  const [currentUser, setCurrentUser] = useState<{
    id: string
    email?: string
    full_name?: string | null
    role: 'student' | 'admin' | 'super_admin'
    tier?: 'free' | 'pro'
    can_post_notices?: boolean
    can_manage_users?: boolean
    can_manage_questions?: boolean
    can_manage_pro?: boolean
    can_manage_monetization_invites?: boolean
    can_view_monetization?: boolean
    can_manage_maintenance?: boolean
    can_process_payouts?: boolean
    can_manage_partners?: boolean
    can_manage_notifications?: boolean
  } | null>(null)
  const [loadingUser, setLoadingUser] = useState<boolean>(true)

  // Security & Audit Tab State
  const [systemAuditLogs, setSystemAuditLogs] = useState<SystemAuditLogRow[]>([])
  const [authAuditLogs, setAuthAuditLogs] = useState<AuthAuditLogRow[]>([])
  const [loadingSecurityAudit, setLoadingSecurityAudit] = useState<boolean>(false)
  const [systemAuditFilter, setSystemAuditFilter] = useState<string>('ALL')
  const [systemAuditSearch, setSystemAuditSearch] = useState<string>('')
  const [expandedDiffId, setExpandedDiffId] = useState<string | null>(null)
  const [authAuditFilter, setAuthAuditFilter] = useState<string>('ALL')
  const [authAuditSearch, setAuthAuditSearch] = useState<string>('')
  const [suspiciousLoginCount, setSuspiciousLoginCount] = useState<number>(0)

  // Monetization Tab State
  const [adminPayouts, setAdminPayouts] = useState<PayoutRow[]>([])
  const [adminWallets, setAdminWallets] = useState<WalletRow[]>([])
  const [adminReferrals, setAdminReferrals] = useState<ReferralRow[]>([])
  const [adminAuditLogs, setAdminAuditLogs] = useState<MonetizationAuditLogRow[]>([])
  const [adminTransactions, setAdminTransactions] = useState<WalletTransactionRow[]>([])
  const [auditEventFilter, setAuditEventFilter] = useState<string>('all')
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<string>('all')
  const [loadingAdminMonetization, setLoadingAdminMonetization] = useState<boolean>(false)
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<'all' | 'pending' | 'processing' | 'completed' | 'failed' | 'rejected'>('all')
  const [payoutProcessingId, setPayoutProcessingId] = useState<string | null>(null)
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationRow[]>([])
  const [showResolvedAlerts, setShowResolvedAlerts] = useState<boolean>(false)
  const [manualPayoutModal, setManualPayoutModal] = useState<{
    payout: PayoutRow
    receiptNote: string
    submitting: boolean
    error: string | null
  } | null>(null)
  const [autoPayoutEnabled, setAutoPayoutEnabled] = useState<boolean>(false)
  const [autoPayoutMaxAmount, setAutoPayoutMaxAmount] = useState<string>('5000')
  const [savingAutoPayout, setSavingAutoPayout] = useState<boolean>(false)

  // Partner & Bulk Coaching State
  const [autoApproveOrgSignup, setAutoApproveOrgSignup] = useState<boolean>(false)
  const [savingAutoApproveOrg, setSavingAutoApproveOrg] = useState<boolean>(false)
  const [partnerApplications, setPartnerApplications] = useState<PartnerApplicationRow[]>([])
  const [bulkBatches, setBulkBatches] = useState<BulkSettlementBatchRow[]>([])
  const [partnerActionId, setPartnerActionId] = useState<string | null>(null)
  const [appReviewRate, setAppReviewRate] = useState<Record<string, string>>({})
  const [appReviewMode, setAppReviewMode] = useState<Record<string, 'online_code' | 'bulk_cash' | 'both'>>({})
  const [directPartnerSearch, setDirectPartnerSearch] = useState<string>('')
  const [directPartnerEdit, setDirectPartnerEdit] = useState<{
    userId: string
    name: string
    accountLabel: 'individual' | 'organization'
    partnerTier: 'student' | 'creator' | 'coaching_center'
    customRate: string
    settlementMode: 'online_code' | 'bulk_cash' | 'both'
    orgName: string
  } | null>(null)
  const [savingDirectPartner, setSavingDirectPartner] = useState<boolean>(false)

  // Notification Automation Templates State
  const [notificationTemplates, setNotificationTemplates] = useState<NotificationTemplateRow[]>([])
  const [loadingTemplates, setLoadingTemplates] = useState<boolean>(false)
  const [templateDrafts, setTemplateDrafts] = useState<Record<string, { title: string; message: string; is_enabled: boolean }>>({})
  const [savingTemplateKey, setSavingTemplateKey] = useState<string | null>(null)
  const [templateMsg, setTemplateMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [securityAlertsViewed, setSecurityAlertsViewed] = useState<boolean>(false)

  // Super Admin Email Audit Alerts State
  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState<boolean>(true)
  const [emailAlertRecipient, setEmailAlertRecipient] = useState<string>('')
  const [emailAlertNewSignup, setEmailAlertNewSignup] = useState<boolean>(true)
  const [emailAlertProUpgrade, setEmailAlertProUpgrade] = useState<boolean>(true)
  const [emailAlertPartnerRequest, setEmailAlertPartnerRequest] = useState<boolean>(true)
  const [emailAlertWithdrawal, setEmailAlertWithdrawal] = useState<boolean>(true)
  const [emailAlertSupportInquiry, setEmailAlertSupportInquiry] = useState<boolean>(true)
  const [emailAlertSecurity, setEmailAlertSecurity] = useState<boolean>(true)
  const [adminEmailLogs, setAdminEmailLogs] = useState<AdminEmailLogRow[]>([])
  const [loadingEmailAlerts, setLoadingEmailAlerts] = useState<boolean>(false)
  const [savingEmailAlerts, setSavingEmailAlerts] = useState<boolean>(false)
  const [sendingTestEmail, setSendingTestEmail] = useState<boolean>(false)
  const [emailAlertMsg, setEmailAlertMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // User Management State
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [totalProfilesCount, setTotalProfilesCount] = useState<number>(0)
  const [loadingProfiles, setLoadingProfiles] = useState<boolean>(true)
  const [userSearch, setUserSearch] = useState<string>('')
  const [trackFilter, setTrackFilter] = useState<string>('All')
  const [roleFilter, setRoleFilter] = useState<string>('All')
  const [quickGrantSearch, setQuickGrantSearch] = useState<string>('')
  const [proGrantSearch, setProGrantSearch] = useState<string>('')
  const [profileActionMsg, setProfileActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [userToDelete, setUserToDelete] = useState<Profile | null>(null)
  const [deletingUser, setDeletingUser] = useState<boolean>(false)

  // Question Bank State
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('')
  const [questions, setQuestions] = useState<Question[]>([])
  const [topics, setTopics] = useState<Topic[]>([])
  const [topicMap, setTopicMap] = useState<Record<string, string>>({})
  const [subjectQuestionCounts, setSubjectQuestionCounts] = useState<Record<string, number>>({})
  const [totalQuestionsCount, setTotalQuestionsCount] = useState<number>(0)
  const [loadingSubjectCounts, setLoadingSubjectCounts] = useState<boolean>(false)
  const [loadingQuestions, setLoadingQuestions] = useState<boolean>(false)
  const [questionSearch, setQuestionSearch] = useState<string>('')
  const [examYearFilter, setExamYearFilter] = useState<string>('All')
  const [currentPage, setCurrentPage] = useState<number>(1)
  const questionsPerPage = 15
  const [showAddQuestionModal, setShowAddQuestionModal] = useState<boolean>(false)
  const [questionActionMsg, setQuestionActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Bulk Wipe for Subject (Super Admin Only)
  const [showBulkWipeModal, setShowBulkWipeModal] = useState<boolean>(false)
  const [wipeConfirmationInput, setWipeConfirmationInput] = useState<string>('')
  const [wipingSubject, setWipingSubject] = useState<boolean>(false)

  // Single Question Form Fields (Add & Edit)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [newSubjectId, setNewSubjectId] = useState<string>('')
  const [newTopicName, setNewTopicName] = useState<string>('')
  const [newQuestionText, setNewQuestionText] = useState<string>('')
  const [newOptionA, setNewOptionA] = useState<string>('')
  const [newOptionB, setNewOptionB] = useState<string>('')
  const [newOptionC, setNewOptionC] = useState<string>('')
  const [newOptionD, setNewOptionD] = useState<string>('')
  const [newCorrectOption, setNewCorrectOption] = useState<'A' | 'B' | 'C' | 'D'>('A')
  const [newExplanation, setNewExplanation] = useState<string>('')
  const [newExamYear, setNewExamYear] = useState<string>('2024')
  const [newImageUrl, setNewImageUrl] = useState<string>('')
  const [submittingQuestion, setSubmittingQuestion] = useState<boolean>(false)

  // Bulk CSV Upload State
  const [showBulkUploadModal, setShowBulkUploadModal] = useState<boolean>(false)
  const [csvFileName, setCsvFileName] = useState<string>('')
  const [parsedQuestions, setParsedQuestions] = useState<ParsedCSVQuestion[]>([])
  const [parsingCsv, setParsingCsv] = useState<boolean>(false)
  const [uploadingCsv, setUploadingCsv] = useState<boolean>(false)
  const [bulkError, setBulkError] = useState<string | null>(null)

  // Support Inbox State (Admin & Super Admin)
  const [supportTickets, setSupportTickets] = useState<SupportTicketWithProfile[]>([])
  const [loadingSupportTickets, setLoadingSupportTickets] = useState<boolean>(false)
  const [supportStatusFilter, setSupportStatusFilter] = useState<'open' | 'all' | 'resolved'>('open')
  const [supportCategoryFilter, setSupportCategoryFilter] = useState<string>('All')
  const [supportSearch, setSupportSearch] = useState<string>('')
  const [selectedAdminTicket, setSelectedAdminTicket] = useState<SupportTicketWithProfile | null>(null)
  const [adminTicketMessages, setAdminTicketMessages] = useState<AdminTicketMessage[]>([])
  const [loadingAdminMessages, setLoadingAdminMessages] = useState<boolean>(false)
  const [adminReplyText, setAdminReplyText] = useState<string>('')
  const [sendingAdminReply, setSendingAdminReply] = useState<boolean>(false)
  const [updatingTicketStatus, setUpdatingTicketStatus] = useState<boolean>(false)
  const [supportActionMsg, setSupportActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Notice Board State (Admin & Super Admin)
  const [notices, setNotices] = useState<Notice[]>([])
  const [loadingNotices, setLoadingNotices] = useState<boolean>(false)
  const [showNoticeModal, setShowNoticeModal] = useState<boolean>(false)
  const [editingNotice, setEditingNotice] = useState<Notice | null>(null)
  const [noticeTitle, setNoticeTitle] = useState<string>('')
  const [noticeContent, setNoticeContent] = useState<string>('')
  const [savingNotice, setSavingNotice] = useState<boolean>(false)
  const [noticeError, setNoticeError] = useState<string | null>(null)
  const [noticeSuccessMsg, setNoticeSuccessMsg] = useState<string | null>(null)
  const [noticeToDelete, setNoticeToDelete] = useState<Notice | null>(null)
  const [deletingNotice, setDeletingNotice] = useState<boolean>(false)

  // Direct Messaging State (Admin to Candidate)
  const [dmTargetUser, setDmTargetUser] = useState<Profile | null>(null)
  const [dmSubject, setDmSubject] = useState<string>('')
  const [dmMessage, setDmMessage] = useState<string>('')
  const [sendingDm, setSendingDm] = useState<boolean>(false)
  const [dmError, setDmError] = useState<string | null>(null)

  // Global CBT Settings State (Super Admin Only)
  const [cbtSettings, setCbtSettings] = useState<CBTSettings>(() => {
    try {
      const stored = localStorage.getItem('jambstar_cbt_settings')
      if (stored) {
        const parsed = JSON.parse(stored)
        return {
          examDuration: typeof parsed.examDuration === 'number' ? parsed.examDuration : 120,
          passingThreshold: typeof parsed.passingThreshold === 'number' ? parsed.passingThreshold : 50,
          questionsPerSubject: typeof parsed.questionsPerSubject === 'number' ? parsed.questionsPerSubject : 40,
          lastUpdated: parsed.lastUpdated,
        }
      }
    } catch {
      // fallback
    }
    return {
      examDuration: 120,
      passingThreshold: 50,
      questionsPerSubject: 40,
    }
  })
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null)

  // System Maintenance State (Super Admin & Staff with can_manage_maintenance)
  const [maintenanceSettings, setMaintenanceSettings] = useState<SystemSettings>({
    id: 'global',
    is_maintenance: false,
    maintenance_message: '',
    maintenance_auto_on_at: null,
    maintenance_auto_off_at: null,
    updated_at: '',
  })
  const [loadingMaintenance, setLoadingMaintenance] = useState<boolean>(false)
  const [savingMaintenance, setSavingMaintenance] = useState<boolean>(false)
  const [maintenanceActionMsg, setMaintenanceActionMsg] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  // Role Checks with normalization (handles 'super_admin', 'superadmin', 'admin' case-insensitively)
  const normalizedRole = currentUser?.role
    ? currentUser.role.toLowerCase().trim().replace(/[\s_-]/g, '')
    : null
  const isSuperAdmin = normalizedRole === 'superadmin'
  const isAdmin = normalizedRole === 'admin' || isSuperAdmin
  const canPostNotices = isSuperAdmin || currentUser?.can_post_notices !== false
  const canManageUsers = isSuperAdmin || currentUser?.can_manage_users !== false
  const canManageQuestions = isSuperAdmin || currentUser?.can_manage_questions !== false
  const canManagePro = isSuperAdmin || currentUser?.can_manage_pro === true
  const canManageMonetizationInvites = isSuperAdmin || currentUser?.can_manage_monetization_invites === true
  const canViewMonetization = isSuperAdmin || currentUser?.can_view_monetization === true
  const canManageMaintenance = isSuperAdmin || currentUser?.can_manage_maintenance === true
  const canProcessPayouts = isSuperAdmin || currentUser?.can_process_payouts === true
  const canManagePartners = isSuperAdmin || currentUser?.can_manage_partners === true
  const canManageNotifications = isSuperAdmin || currentUser?.can_manage_notifications !== false
  const adminPendingPayoutsCount = useMemo(
    () => adminPayouts.filter((p) => p.status === 'pending').length,
    [adminPayouts]
  )

  // ---------------------------------------------------------------------------
  // Data Fetching
  // ---------------------------------------------------------------------------

  // Fetch current user details & role from Supabase
  const fetchCurrentUser = async () => {
    setLoadingUser(true)
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle()

        const rawRole = profile?.role
        const clean = rawRole ? rawRole.toLowerCase().trim().replace(/[\s_-]/g, '') : ''
        const role: 'student' | 'admin' | 'super_admin' =
          clean === 'superadmin' ? 'super_admin' : clean === 'admin' ? 'admin' : 'student'

        setCurrentUser({
          id: user.id,
          email: user.email,
          full_name: profile?.full_name || null,
          role,
          tier: profile?.tier || 'free',
          can_post_notices: profile?.can_post_notices !== false,
          can_manage_users: profile?.can_manage_users !== false,
          can_manage_questions: profile?.can_manage_questions !== false,
          can_manage_pro: profile?.can_manage_pro === true,
          can_manage_monetization_invites: profile?.can_manage_monetization_invites === true,
          can_view_monetization: profile?.can_view_monetization === true,
          can_manage_maintenance: profile?.can_manage_maintenance === true,
          can_process_payouts: profile?.can_process_payouts === true,
          can_manage_partners: profile?.can_manage_partners === true,
          can_manage_notifications: profile?.can_manage_notifications !== false,
        })
      }
    } catch (err) {
      console.error('Error fetching current user:', err)
    } finally {
      setLoadingUser(false)
    }
  }

  // Load Profiles with exact server-side count
  const fetchProfiles = async () => {
    setLoadingProfiles(true)
    try {
      const { data, count, error } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: false })
        .order('created_at', { ascending: false })

      if (error) throw error
      const fetched = data || []
      setProfiles(fetched)
      setTotalProfilesCount(count !== null && count !== undefined ? count : fetched.length)
    } catch (err: unknown) {
      const e = err as Error
      console.error('Error fetching profiles:', e)
    } finally {
      setLoadingProfiles(false)
    }
  }

  // Load Dynamic Exact Question Counts Per Subject (Supabase exact count query)
  const fetchExactSubjectCounts = async (subjectsList?: Subject[]) => {
    const list = subjectsList && subjectsList.length > 0 ? subjectsList : subjects
    if (!list || list.length === 0) return

    setLoadingSubjectCounts(true)
    try {
      // 1. Query exact count dynamically per subject via Supabase head query
      const countPromises = list.map(async (subj) => {
        const { count, error } = await supabase
          .from('questions')
          .select('*', { count: 'exact', head: true })
          .eq('subject_id', subj.id)

        if (error) {
          console.error(`Error counting questions for subject ${subj.id} (${subj.name}):`, error)
          return { id: subj.id, count: 0 }
        }
        return { id: subj.id, count: count ?? 0 }
      })

      // 2. Query exact total questions count across the entire questions table
      const totalPromise = supabase
        .from('questions')
        .select('*', { count: 'exact', head: true })

      const [countsResults, totalRes] = await Promise.all([
        Promise.all(countPromises),
        totalPromise,
      ])

      const countsMap: Record<string, number> = {}
      countsResults.forEach(({ id, count }) => {
        countsMap[id] = count
      })
      setSubjectQuestionCounts(countsMap)

      if (totalRes.count !== null && totalRes.count !== undefined) {
        setTotalQuestionsCount(totalRes.count)
      } else {
        setTotalQuestionsCount(Object.values(countsMap).reduce((a, b) => a + b, 0))
      }
    } catch (err) {
      console.error('Error fetching exact question counts:', err)
    } finally {
      setLoadingSubjectCounts(false)
    }
  }

  // Load Subjects and calculate exact question counts immediately upon page load
  const fetchSubjects = async () => {
    try {
      const { data, error } = await supabase
        .from('subjects')
        .select('id, name, code, icon, is_compulsory, description')
        .order('name', { ascending: true })

      if (error) throw error
      if (data && data.length > 0) {
        setSubjects(data)
        if (!selectedSubjectId) setSelectedSubjectId(data[0].id)
        if (!newSubjectId) setNewSubjectId(data[0].id)
        // Immediately fetch exact dynamic question counts for all subjects
        await fetchExactSubjectCounts(data)
      }
    } catch (err: unknown) {
      const e = err as Error
      console.error('Error fetching subjects:', e)
    }
  }

  // Load Topics and build topic lookup map
  const fetchTopics = async () => {
    try {
      const { data, error } = await supabase
        .from('topics')
        .select('*')
        .order('name', { ascending: true })

      if (error) {
        if (error.code === 'PGRST205' || error.message?.includes('schema cache')) {
          return
        }
        console.warn('Error fetching topics:', error.message)
        return
      }

      if (data) {
        setTopics(data as Topic[])
        const map: Record<string, string> = {}
        data.forEach((t) => {
          map[t.id] = t.name
        })
        setTopicMap(map)
      }
    } catch {
      // Gracefully handle if table does not exist
    }
  }

  // Load Detailed Questions for Selected Subject
  const fetchQuestions = async (subjectId: string) => {
    if (!subjectId) return
    setLoadingQuestions(true)
    try {
      const { data, count, error } = await supabase
        .from('questions')
        .select('*', { count: 'exact' })
        .eq('subject_id', subjectId)
        .order('created_at', { ascending: false })

      if (error) throw error
      setQuestions(data || [])
      if (count !== null && count !== undefined) {
        setSubjectQuestionCounts((prev) => ({ ...prev, [subjectId]: count }))
      }
    } catch (err: unknown) {
      const e = err as Error
      console.error('Error fetching questions:', e)
    } finally {
      setLoadingQuestions(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Support Inbox Engine (Admin & Super Admin)
  // ---------------------------------------------------------------------------

  // Load All Support Tickets across platform with Candidate Profile Enrichment
  const fetchSupportTickets = async () => {
    setLoadingSupportTickets(true)
    try {
      const { data, error } = await supabase
        .from('support_tickets')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error

      const rawTickets = data || []
      const userIds = Array.from(new Set(rawTickets.map((t) => t.user_id).filter(Boolean))) as string[]

      const profileMap: Record<string, { full_name: string | null; track: string; role: string }> = {}
      if (userIds.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name, track, role')
          .in('id', userIds)

        if (profs) {
          profs.forEach((p) => {
            profileMap[p.id] = p
          })
        }
      }

      const enriched: SupportTicketWithProfile[] = rawTickets.map((t) => {
        const prof = t.user_id ? profileMap[t.user_id] : null
        return {
          ...t,
          candidate: prof
            ? {
                full_name: prof.full_name,
                email: undefined,
                track: prof.track,
                role: prof.role,
              }
            : null,
        }
      })

      setSupportTickets(enriched)

      // Keep active ticket fresh if already chosen
      if (selectedAdminTicket) {
        const updated = enriched.find((t) => t.id === selectedAdminTicket.id)
        if (updated) setSelectedAdminTicket(updated)
      } else if (enriched.length > 0) {
        handleSelectAdminTicket(enriched[0])
      }
    } catch (err: unknown) {
      const e = err as Error
      console.error('Error fetching support tickets for admin:', e)
    } finally {
      setLoadingSupportTickets(false)
    }
  }

  // Load conversation messages for selected ticket
  const fetchAdminTicketMessages = async (ticketId: string) => {
    setLoadingAdminMessages(true)
    try {
      const { data, error } = await supabase
        .from('ticket_messages')
        .select('*')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true })

      if (error) throw error
      setAdminTicketMessages(data || [])
    } catch (err) {
      console.error('Error fetching admin ticket messages:', err)
    } finally {
      setLoadingAdminMessages(false)
    }
  }

  const handleSelectAdminTicket = (ticket: SupportTicketWithProfile) => {
    setSelectedAdminTicket(ticket)
    setAdminReplyText('')
    setSupportActionMsg(null)
    fetchAdminTicketMessages(ticket.id)
  }

  // Admin reply handler
  const handleSendAdminReply = async () => {
    if (!selectedAdminTicket || !adminReplyText.trim() || !currentUser) return
    setSendingAdminReply(true)
    setSupportActionMsg(null)
    try {
      const staffLabel = currentUser.full_name || 'Staff Member'
      const roleTag = isSuperAdmin ? 'Super Admin' : 'Admin'
      const senderDisplayName = `🛡️ ${staffLabel} (${roleTag})`

      const { data, error } = await supabase
        .from('ticket_messages')
        .insert({
          ticket_id: selectedAdminTicket.id,
          sender_id: currentUser.id,
          sender_name: senderDisplayName,
          message: adminReplyText.trim(),
        })
        .select()
        .single()

      if (error) throw error

      setAdminTicketMessages((prev) => [...prev, data as AdminTicketMessage])
      setAdminReplyText('')

      // Touch ticket updated_at
      await supabase
        .from('support_tickets')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', selectedAdminTicket.id)

      setSupportActionMsg({ type: 'success', text: 'Admin reply posted to conversation thread.' })
    } catch (err: unknown) {
      const e = err as Error
      setSupportActionMsg({ type: 'error', text: `Failed to send reply: ${e.message}` })
    } finally {
      setSendingAdminReply(false)
    }
  }

  // Admin toggle ticket status (Mark as Resolved / Reopen)
  const handleToggleTicketStatus = async () => {
    if (!selectedAdminTicket) return
    const newStatus: 'open' | 'resolved' = selectedAdminTicket.status === 'open' ? 'resolved' : 'open'
    setUpdatingTicketStatus(true)
    setSupportActionMsg(null)
    try {
      const { error } = await supabase
        .from('support_tickets')
        .update({
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedAdminTicket.id)

      if (error) throw error

      setSelectedAdminTicket((prev) => (prev ? { ...prev, status: newStatus } : null))
      setSupportTickets((prev) =>
        prev.map((t) => (t.id === selectedAdminTicket.id ? { ...t, status: newStatus } : t))
      )
      setSupportActionMsg({
        type: 'success',
        text: `Ticket successfully marked as ${newStatus === 'resolved' ? 'Resolved' : 'Open'}.`,
      })
    } catch (err: unknown) {
      const e = err as Error
      setSupportActionMsg({ type: 'error', text: `Failed to update status: ${e.message}` })
    } finally {
      setUpdatingTicketStatus(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Notice Board Handlers
  // ---------------------------------------------------------------------------
  const fetchNotices = async () => {
    setLoadingNotices(true)
    try {
      const { data, error } = await supabase
        .from('notices')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      setNotices((data as Notice[]) || [])
    } catch (err: unknown) {
      console.error('Error fetching notices:', err)
    } finally {
      setLoadingNotices(false)
    }
  }

  const handleOpenCreateNotice = () => {
    setEditingNotice(null)
    setNoticeTitle('')
    setNoticeContent('')
    setNoticeError(null)
    setShowNoticeModal(true)
  }

  const handleOpenEditNotice = (n: Notice) => {
    setEditingNotice(n)
    setNoticeTitle(n.title)
    setNoticeContent(n.content)
    setNoticeError(null)
    setShowNoticeModal(true)
  }

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!noticeTitle.trim() || !noticeContent.trim()) {
      setNoticeError('Please provide both an announcement title and message content.')
      return
    }

    setSavingNotice(true)
    setNoticeError(null)
    try {
      if (editingNotice) {
        const { error } = await supabase
          .from('notices')
          .update({
            title: noticeTitle.trim(),
            content: noticeContent.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingNotice.id)

        if (error) throw error
        setNoticeSuccessMsg('Announcement updated successfully.')
      } else {
        const { error } = await supabase
          .from('notices')
          .insert({
            title: noticeTitle.trim(),
            content: noticeContent.trim(),
            created_by: currentUser?.id || null,
          })

        if (error) throw error
        setNoticeSuccessMsg('Announcement published successfully.')
      }

      setShowNoticeModal(false)
      fetchNotices()
      setTimeout(() => setNoticeSuccessMsg(null), 3500)
    } catch (err: unknown) {
      const e = err as Error
      setNoticeError(e.message || 'Failed to save announcement.')
    } finally {
      setSavingNotice(false)
    }
  }

  const handleDeleteNotice = async () => {
    if (!noticeToDelete) return
    setDeletingNotice(true)
    try {
      const { error } = await supabase
        .from('notices')
        .delete()
        .eq('id', noticeToDelete.id)

      if (error) throw error
      setNoticeToDelete(null)
      setNoticeSuccessMsg('Announcement deleted successfully.')
      fetchNotices()
      setTimeout(() => setNoticeSuccessMsg(null), 3500)
    } catch (err: unknown) {
      console.error('Error deleting notice:', err)
    } finally {
      setDeletingNotice(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Super Admin: Admin Access Permission Delegation Handlers
  // ---------------------------------------------------------------------------
  const handleToggleAdminPermission = async (
    adminId: string,
    permission:
      | 'can_post_notices'
      | 'can_manage_users'
      | 'can_manage_questions'
      | 'can_manage_pro'
      | 'can_manage_monetization_invites'
      | 'can_view_monetization'
      | 'can_manage_maintenance'
      | 'can_process_payouts'
      | 'can_manage_partners'
      | 'can_manage_notifications',
    currentVal: boolean
  ) => {
    if (!isSuperAdmin) {
      setProfileActionMsg({ type: 'error', text: 'Unauthorized: Only Super Admins can update admin permissions.' })
      return
    }

    const newVal = !currentVal
    // Optimistic UI state update
    setProfiles((prev) =>
      prev.map((p) => (p.id === adminId ? { ...p, [permission]: newVal } : p))
    )

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ [permission]: newVal })
        .eq('id', adminId)

      if (error) throw error

      setProfileActionMsg({
        type: 'success',
        text: 'Admin permission updated successfully.',
      })
      setTimeout(() => setProfileActionMsg(null), 3000)
    } catch (err: unknown) {
      const e = err as Error
      // Revert optimistic update
      setProfiles((prev) =>
        prev.map((p) => (p.id === adminId ? { ...p, [permission]: currentVal } : p))
      )
      setProfileActionMsg({ type: 'error', text: `Failed to update permission: ${e.message}` })
    }
  }

  // ---------------------------------------------------------------------------
  // Admin Direct Message Handlers
  // ---------------------------------------------------------------------------
  const handleOpenDirectMessage = (target: Profile) => {
    setDmTargetUser(target)
    setDmSubject(`Important Notification for ${target.full_name || 'Candidate'}`)
    setDmMessage('')
    setDmError(null)
  }

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dmTargetUser || !dmSubject.trim() || !dmMessage.trim()) return
    if (!currentUser?.id) {
      setDmError('Admin session not detected.')
      return
    }

    const targetCandidateId = dmTargetUser.id
    setSendingDm(true)
    setDmError(null)
    try {
      // 1. Create support_tickets row explicitly owned by targetCandidateId, status: 'open'
      const { data: ticket, error: ticketErr } = await supabase
        .from('support_tickets')
        .insert({
          user_id: targetCandidateId,
          guest_name: dmTargetUser.full_name || null,
          subject: dmSubject.trim(),
          category: 'Direct Message',
          status: 'open',
        })
        .select()
        .single()

      if (ticketErr) throw ticketErr
      if (!ticket) throw new Error('Could not create ticket')

      // 2. Insert message into ticket_messages
      const adminLabel =
        currentUser.full_name || (isSuperAdmin ? 'Super Admin' : 'Admin Support')

      const { error: msgErr } = await supabase
        .from('ticket_messages')
        .insert({
          ticket_id: ticket.id,
          sender_id: currentUser.id,
          sender_name: adminLabel,
          message: dmMessage.trim(),
          is_read: false,
        })

      if (msgErr) throw msgErr

      setProfileActionMsg({
        type: 'success',
        text: `Direct message successfully sent to ${dmTargetUser.full_name || 'candidate'}!`,
      })
      setDmTargetUser(null)
      setDmSubject('')
      setDmMessage('')
      fetchSupportTickets()
      setTimeout(() => setProfileActionMsg(null), 4000)
    } catch (err: unknown) {
      const e = err as Error
      setDmError(e.message || 'Failed to send direct message.')
    } finally {
      setSendingDm(false)
    }
  }

  const fetchMaintenanceData = async () => {
    setLoadingMaintenance(true)
    try {
      const s = await fetchSystemSettings()
      setMaintenanceSettings(s)
      setAutoPayoutEnabled(s.auto_payout_enabled === true)
      setAutoPayoutMaxAmount(String(s.auto_payout_max_amount ?? 5000))
    } catch (err) {
      console.warn('Failed to load maintenance settings:', err)
    } finally {
      setLoadingMaintenance(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCurrentUser()
      fetchProfiles()
      fetchSubjects()
      fetchTopics()
      fetchSupportTickets()
      fetchNotices()
      fetchMaintenanceData()
    }, 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (selectedSubjectId) {
      const timer = setTimeout(() => {
        fetchQuestions(selectedSubjectId)
        setCurrentPage(1)
      }, 0)
      return () => clearTimeout(timer)
    }
  }, [selectedSubjectId])

  // ---------------------------------------------------------------------------
  // Super Admin: User Role Switcher & Account Management
  // ---------------------------------------------------------------------------

  // Update user role in profiles table
  const handleUpdateRole = async (userId: string, newRole: 'student' | 'admin' | 'super_admin') => {
    if (!isSuperAdmin) {
      setProfileActionMsg({ type: 'error', text: 'Unauthorized: Only Super Admins can modify user roles.' })
      return
    }

    // Safeguard: Prevent self-demotion
    if (userId === currentUser?.id) {
      setProfileActionMsg({ type: 'error', text: 'Safeguard active: You cannot modify or demote your own Super Admin account.' })
      return
    }

    setProfileActionMsg(null)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole })
        .eq('id', userId)

      if (error) throw error

      const targetUser = profiles.find((p) => p.id === userId)
      const userName = targetUser?.full_name || `User (${userId.slice(0, 8)}...)`
      const roleLabel = newRole === 'super_admin' ? 'Super Admin' : newRole === 'admin' ? 'Admin' : 'Student'

      setProfiles((prev) =>
        prev.map((p) => (p.id === userId ? { ...p, role: newRole } : p))
      )
      setProfileActionMsg({ type: 'success', text: `Role for "${userName}" successfully updated to ${roleLabel}.` })

      // Automatically re-fetch profiles from database to sync exact metric counts & state
      await fetchProfiles()
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: `Failed to update role: ${e.message}` })
    }
  }

  // Super Admin & Authorized Staff: Manual Pro Tier Switcher (Bypass Payment)
  const handleToggleUserTier = async (userId: string, targetTier: 'free' | 'pro') => {
    if (!canManagePro) {
      setProfileActionMsg({ type: 'error', text: 'Unauthorized: You do not have permission to manage JAMBStar Pro tier access.' })
      return
    }

    const targetUser = profiles.find((p) => p.id === userId)
    const userName = targetUser?.full_name || `User (${userId.slice(0, 8)}...)`

    // Optimistic UI state update
    setProfiles((prev) =>
      prev.map((p) => (p.id === userId ? { ...p, tier: targetTier } : p))
    )

    try {
      const nowIso = new Date().toISOString()
      const updatePayload =
        targetTier === 'pro'
          ? {
              tier: 'pro',
              is_pro: true,
              monetization_status: 'invited',
              monetization_invited_at: nowIso,
            }
          : { tier: 'free', is_pro: false }

      const { error } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', userId)

      if (error) throw error

      if (targetTier === 'pro') {
        setProfileActionMsg({
          type: 'success',
          text: `⭐ JAMBStar Pro Access manually granted to "${userName}". Payment successfully bypassed.`,
        })
      } else {
        setProfileActionMsg({
          type: 'success',
          text: `JAMBStar Pro Access revoked for "${userName}". Account returned to Free tier.`,
        })
      }

      await fetchProfiles()
    } catch (err: unknown) {
      const e = err as Error
      // Revert optimistic update
      setProfiles((prev) =>
        prev.map((p) => (p.id === userId ? { ...p, tier: targetUser?.tier || 'free' } : p))
      )
      setProfileActionMsg({ type: 'error', text: `Failed to update Pro tier: ${e.message}` })
    }
  }

  // Delete Candidate Account
  const handleConfirmDeleteUser = async () => {
    if (!userToDelete || !isSuperAdmin) return

    // Safeguard: Prevent self-deletion
    if (userToDelete.id === currentUser?.id) {
      setProfileActionMsg({ type: 'error', text: 'Safeguard active: You cannot delete your own active account.' })
      setUserToDelete(null)
      return
    }

    setDeletingUser(true)
    setProfileActionMsg(null)

    try {
      const { error } = await supabase
        .from('profiles')
        .delete()
        .eq('id', userToDelete.id)

      if (error) throw error

      setProfiles((prev) => prev.filter((p) => p.id !== userToDelete.id))
      setProfileActionMsg({
        type: 'success',
        text: `Account for "${userToDelete.full_name || userToDelete.id}" has been deleted.`,
      })
      setUserToDelete(null)

      // Automatically re-fetch profiles from database to sync exact metric counts & state
      await fetchProfiles()
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: `Failed to delete account: ${e.message}` })
    } finally {
      setDeletingUser(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Monetization & Affiliate Management Handlers
  // ---------------------------------------------------------------------------

  const fetchAdminMonetizationData = async () => {
    setLoadingAdminMonetization(true)
    try {
      const { data: payoutsData } = await supabase
        .from('payouts')
        .select('*')
        .order('created_at', { ascending: false })

      if (payoutsData) setAdminPayouts(payoutsData)

      const { data: walletsData } = await supabase
        .from('wallets')
        .select('*')
        .order('balance', { ascending: false })

      if (walletsData) setAdminWallets(walletsData)

      const { data: referralsData } = await supabase
        .from('referrals')
        .select('*')
        .order('created_at', { ascending: false })

      if (referralsData) setAdminReferrals(referralsData)

      const { data: logsData } = await supabase
        .from('monetization_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)

      if (logsData) setAdminAuditLogs(logsData)

      const { data: txData } = await supabase
        .from('wallet_transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)

      if (txData) setAdminTransactions(txData)

      const { data: notifData } = await supabase
        .from('admin_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50)

      if (notifData) setAdminNotifications(notifData)

      const s = await fetchSystemSettings()
      setAutoPayoutEnabled(s.auto_payout_enabled === true)
      setAutoPayoutMaxAmount(String(s.auto_payout_max_amount ?? 5000))
      setAutoApproveOrgSignup(s.auto_approve_org_signup === true)

      const { data: appData } = await supabase
        .from('partner_applications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)
      if (appData) setPartnerApplications(appData)

      const { data: batchData } = await supabase
        .from('bulk_settlement_batches')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)
      if (batchData) setBulkBatches(batchData)
    } catch (err) {
      console.warn('Error fetching admin monetization data:', err)
    } finally {
      setLoadingAdminMonetization(false)
    }
  }

  // Live Realtime Sync for Payouts, Admin Notifications, Partner Applications & Bulk Batches
  useEffect(() => {
    if (!canViewMonetization && !canProcessPayouts && !canManagePartners) return

    const channel = supabase
      .channel('admin-payouts-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payouts' },
        () => {
          fetchAdminMonetizationData()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'admin_notifications' },
        () => {
          fetchAdminMonetizationData()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'partner_applications' },
        () => {
          fetchAdminMonetizationData()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bulk_settlement_batches' },
        () => {
          fetchAdminMonetizationData()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [canViewMonetization, canProcessPayouts, canManagePartners])

  // Fetch System-Wide Security Audit Logs & Login Telemetry
  const fetchSecurityAuditData = async () => {
    setLoadingSecurityAudit(true)
    try {
      // 1. Fetch immutable system audit logs
      const { data: sysLogs, error: sysErr } = await supabase
        .from('system_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)

      if (!sysErr && sysLogs) {
        setSystemAuditLogs(sysLogs)
      }

      // 2. Fetch authentication & login audit logs
      const { data: authLogs, error: authErr } = await supabase
        .from('auth_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)

      if (!authErr && authLogs) {
        setAuthAuditLogs(authLogs)

        // Tally anomalous login bursts in past 24 hours
        const past24h = Date.now() - 24 * 60 * 60 * 1000
        const suspicious = authLogs.filter(
          (l: AuthAuditLogRow) => l.is_suspicious && new Date(l.created_at).getTime() >= past24h
        )
        setSuspiciousLoginCount(suspicious.length)
      }
    } catch (err) {
      console.warn('Error fetching security audit logs:', err)
    } finally {
      setLoadingSecurityAudit(false)
    }
  }

  // Super Admin: Bulk Invite All Uninvited Pro Users
  const handleInviteAllProUsers = async () => {
    if (!isSuperAdmin && !canManageMonetizationInvites) {
      setProfileActionMsg({ type: 'error', text: 'Unauthorized: You do not have permission to manage monetization invites.' })
      return
    }

    try {
      const nowIso = new Date().toISOString()
      const { data, error } = await supabase
        .from('profiles')
        .update({
          monetization_status: 'invited',
          monetization_invited_at: nowIso,
          updated_at: nowIso,
        })
        .or('tier.eq.pro,is_pro.eq.true')
        .or('monetization_status.is.null,monetization_status.eq.none')
        .select('id')

      if (error) throw error

      const count = data ? data.length : 0
      setProfileActionMsg({
        type: 'success',
        text: `Successfully sent monetization invitations to ${count} uninvited Pro candidate(s).`,
      })
      setTimeout(() => setProfileActionMsg(null), 5000)
      fetchProfiles()
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: `Failed to invite Pro candidates: ${e.message}` })
    }
  }

  // Re-issue Monetization Invite for an Individual Candidate
  const handleReissueMonetizationInvite = async (candidateId: string, candidateName?: string | null) => {
    if (!canManageMonetizationInvites) {
      setProfileActionMsg({ type: 'error', text: 'Unauthorized: You do not have permission to manage monetization invites.' })
      return
    }

    try {
      const nowIso = new Date().toISOString()
      const { error } = await supabase
        .from('profiles')
        .update({
          monetization_status: 'invited',
          monetization_invited_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', candidateId)

      if (error) throw error

      setProfiles((prev) =>
        prev.map((p) =>
          p.id === candidateId
            ? { ...p, monetization_status: 'invited', monetization_invited_at: nowIso }
            : p
        )
      )

      setProfileActionMsg({
        type: 'success',
        text: `Monetization invitation successfully issued to ${candidateName || 'candidate'}.`,
      })
      setTimeout(() => setProfileActionMsg(null), 4000)
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: `Failed to issue monetization invite: ${e.message}` })
    }
  }

  // Support Ticket: Re-issue Monetization Invitation & Resolve Ticket
  const handleTicketReissueMonetization = async (ticket: SupportTicketWithProfile) => {
    if (!canManageMonetizationInvites) {
      alert('Unauthorized: You do not have permission to manage monetization invites.')
      return
    }

    const candidateId = ticket.user_id
    if (!candidateId) {
      alert('This ticket was submitted by a guest without a candidate account ID.')
      return
    }

    try {
      const nowIso = new Date().toISOString()

      // 1. Update candidate profile to 'invited'
      const { error: profErr } = await supabase
        .from('profiles')
        .update({
          monetization_status: 'invited',
          monetization_invited_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', candidateId)

      if (profErr) throw profErr

      // 2. Post reply in ticket
      const replyMsg = 'Hello! Your monetization invitation has been successfully re-issued. You can now accept the invitation from your Dashboard or the Affiliate tab to setup your payout bank details.'
      await supabase.from('ticket_messages').insert({
        ticket_id: ticket.id,
        sender_id: currentUser?.id || null,
        sender_name: currentUser?.full_name ? `${currentUser.full_name} (Admin)` : 'JAMBStar Support',
        message: replyMsg,
      })

      // 3. Resolve ticket
      await supabase
        .from('support_tickets')
        .update({ status: 'resolved', updated_at: nowIso })
        .eq('id', ticket.id)

      // Refresh ticket messages and ticket list
      fetchAdminTicketMessages(ticket.id)
      fetchSupportTickets()
      fetchProfiles()

      alert('Monetization invitation re-issued and support ticket marked resolved.')
    } catch (err: unknown) {
      const e = err as Error
      alert('Failed to re-issue monetization invitation: ' + e.message)
    }
  }

  // Payout Actions using atomic SECURITY DEFINER RPCs & Edge Functions
  const handlePaystackAdminPayout = async (payout: PayoutRow) => {
    if (!canProcessPayouts) {
      setProfileActionMsg({ type: 'error', text: 'Unauthorized: You do not have permission to process payouts.' })
      return
    }
    if (
      !window.confirm(
        `Send ₦${Number(payout.amount).toLocaleString()} via Paystack Transfer to ${payout.account_name} (${payout.bank_name} • ${payout.account_number})?`
      )
    ) {
      return
    }

    setPayoutProcessingId(payout.id)
    try {
      const { data: edgeData, error: edgeErr } = await supabase.functions.invoke('execute-paystack-payout', {
        body: { payout_id: payout.id, mode: 'paystack_admin' },
      })

      if (edgeErr) throw new Error(edgeErr.message || 'Failed to invoke Paystack payout function.')

      if (edgeData?.success) {
        setProfileActionMsg({
          type: 'success',
          text:
            edgeData.status === 'completed'
              ? `⚡ Paystack transfer of ₦${Number(payout.amount).toLocaleString()} completed!`
              : `⚡ Paystack transfer of ₦${Number(payout.amount).toLocaleString()} initiated (awaiting bank webhook).`,
        })
      } else if (edgeData?.fallback_to_manual) {
        setProfileActionMsg({
          type: 'error',
          text: edgeData.message || 'Paystack balance is low. Payout reverted to pending for manual bank transfer.',
        })
      } else {
        setProfileActionMsg({
          type: 'error',
          text: edgeData?.message || 'Paystack transfer could not be completed.',
        })
      }

      setTimeout(() => setProfileActionMsg(null), 6000)
      await fetchAdminMonetizationData()
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: `Paystack transfer error: ${e.message}` })
    } finally {
      setPayoutProcessingId(null)
    }
  }

  const handleManualPayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualPayoutModal) return
    const cleanNote = manualPayoutModal.receiptNote.trim()
    if (cleanNote.length < 4) {
      setManualPayoutModal((prev) =>
        prev ? { ...prev, error: 'Please enter a valid Bank Session ID / Transfer Reference (min 4 characters).' } : null
      )
      return
    }

    setManualPayoutModal((prev) => (prev ? { ...prev, submitting: true, error: null } : null))
    try {
      const { data, error } = await supabase.rpc('admin_record_manual_payout', {
        p_payout_id: manualPayoutModal.payout.id,
        p_receipt_note: cleanNote,
      })

      if (error) throw error
      if (!data?.success) {
        throw new Error(data?.message || 'Failed to record manual payout.')
      }

      setProfileActionMsg({
        type: 'success',
        text: `🏦 Manual bank payout of ₦${Number(manualPayoutModal.payout.amount).toLocaleString()} recorded and alerts resolved.`,
      })
      setManualPayoutModal(null)
      setTimeout(() => setProfileActionMsg(null), 5000)
      await fetchAdminMonetizationData()
    } catch (err: unknown) {
      const errObj = err as Error
      setManualPayoutModal((prev) =>
        prev ? { ...prev, submitting: false, error: errObj.message || 'Failed to record manual payout.' } : null
      )
    }
  }

  const handleSaveAutoPayoutSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSuperAdmin) return
    const maxAmt = Number(autoPayoutMaxAmount)
    if (isNaN(maxAmt) || maxAmt < 500) {
      setProfileActionMsg({ type: 'error', text: 'Max Auto-Payout Amount must be at least ₦500.' })
      return
    }

    setSavingAutoPayout(true)
    try {
      const res = await updateSystemSettings({
        auto_payout_enabled: autoPayoutEnabled,
        auto_payout_max_amount: maxAmt,
      })
      if (!res.success) throw new Error(res.error || 'Failed to save auto-payout settings.')

      setProfileActionMsg({
        type: 'success',
        text: `Auto-Payout settings saved (${autoPayoutEnabled ? 'Enabled' : 'Disabled'}, max ₦${maxAmt.toLocaleString()}).`,
      })
      setTimeout(() => setProfileActionMsg(null), 4000)
    } catch (err: unknown) {
      const errObj = err as Error
      setProfileActionMsg({ type: 'error', text: errObj.message })
    } finally {
      setSavingAutoPayout(false)
    }
  }

  const handleMarkNotificationRead = async (notifId: string) => {
    try {
      await supabase.rpc('mark_admin_notification_read', { p_notification_id: notifId })
      if (currentUser?.id) {
        setAdminNotifications((prev) =>
          prev.map((n) =>
            n.id === notifId && !n.read_by.includes(currentUser.id)
              ? { ...n, read_by: [...n.read_by, currentUser.id] }
              : n
          )
        )
      }
    } catch (err) {
      console.warn('Could not mark notification read:', err)
    }
  }

  // Partner & Bulk Coaching Admin Handlers
  const fetchNotificationTemplates = async () => {
    setLoadingTemplates(true)
    try {
      const { data, error } = await supabase
        .from('notification_templates')
        .select('*')
        .order('category', { ascending: true })
        .order('label', { ascending: true })
      if (error) throw error
      const rows = (data as NotificationTemplateRow[]) || []
      setNotificationTemplates(rows)
      const drafts: Record<string, { title: string; message: string; is_enabled: boolean }> = {}
      rows.forEach((r) => {
        drafts[r.event_key] = {
          title: r.title_template,
          message: r.message_template,
          is_enabled: r.is_enabled,
        }
      })
      setTemplateDrafts(drafts)
    } catch (err) {
      console.error('Error loading notification templates:', err)
    } finally {
      setLoadingTemplates(false)
    }
  }

  const handleSaveNotificationTemplate = async (eventKey: string) => {
    const draft = templateDrafts[eventKey]
    if (!draft) return
    setSavingTemplateKey(eventKey)
    setTemplateMsg(null)
    try {
      const { data, error } = await supabase.rpc('admin_save_notification_template', {
        p_event_key: eventKey,
        p_title: draft.title,
        p_message: draft.message,
        p_is_enabled: draft.is_enabled,
      })
      if (error) throw error
      if (!data?.success) throw new Error(data?.message || 'Failed to save template.')
      setTemplateMsg({ type: 'success', text: `Saved template "${eventKey}" successfully.` })
      fetchNotificationTemplates()
    } catch (err: unknown) {
      const e = err as Error
      setTemplateMsg({ type: 'error', text: e.message || 'Could not save template.' })
    } finally {
      setSavingTemplateKey(null)
    }
  }

  const handleResetNotificationTemplate = async (eventKey: string) => {
    setSavingTemplateKey(eventKey)
    setTemplateMsg(null)
    try {
      const { data, error } = await supabase.rpc('admin_reset_notification_template', {
        p_event_key: eventKey,
      })
      if (error) throw error
      if (!data?.success) throw new Error(data?.message || 'Failed to reset template.')
      setTemplateMsg({ type: 'success', text: `Reset "${eventKey}" to default wording.` })
      fetchNotificationTemplates()
    } catch (err: unknown) {
      const e = err as Error
      setTemplateMsg({ type: 'error', text: e.message || 'Could not reset template.' })
    } finally {
      setSavingTemplateKey(null)
    }
  }

  const fetchEmailAlertSettingsAndLogs = async () => {
    if (!isSuperAdmin) return
    setLoadingEmailAlerts(true)
    try {
      const [{ data: sysData }, { data: logData }] = await Promise.all([
        supabase
          .from('system_settings')
          .select(
            'admin_email_alerts_enabled, admin_alert_recipient_email, email_alert_new_signup, email_alert_pro_upgrade, email_alert_partner_request, email_alert_withdrawal, email_alert_support_inquiry, email_alert_security'
          )
          .eq('id', 'global')
          .maybeSingle(),
        supabase
          .from('admin_email_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20),
      ])

      if (sysData) {
        setEmailAlertsEnabled(sysData.admin_email_alerts_enabled !== false)
        setEmailAlertRecipient(sysData.admin_alert_recipient_email || currentUser?.email || '')
        setEmailAlertNewSignup(sysData.email_alert_new_signup !== false)
        setEmailAlertProUpgrade(sysData.email_alert_pro_upgrade !== false)
        setEmailAlertPartnerRequest(sysData.email_alert_partner_request !== false)
        setEmailAlertWithdrawal(sysData.email_alert_withdrawal !== false)
        setEmailAlertSupportInquiry(sysData.email_alert_support_inquiry !== false)
        setEmailAlertSecurity(sysData.email_alert_security !== false)
      }
      if (logData) {
        setAdminEmailLogs(logData as AdminEmailLogRow[])
      }
    } catch (err) {
      console.error('Error loading email alert settings:', err)
    } finally {
      setLoadingEmailAlerts(false)
    }
  }

  const handleSaveEmailAlertSettings = async () => {
    if (!isSuperAdmin) return
    setSavingEmailAlerts(true)
    setEmailAlertMsg(null)
    try {
      const { data, error } = await supabase.rpc('super_admin_update_email_alert_settings', {
        p_enabled: emailAlertsEnabled,
        p_recipient_email: emailAlertRecipient.trim(),
        p_new_signup: emailAlertNewSignup,
        p_pro_upgrade: emailAlertProUpgrade,
        p_partner_request: emailAlertPartnerRequest,
        p_withdrawal: emailAlertWithdrawal,
        p_support_inquiry: emailAlertSupportInquiry,
        p_security: emailAlertSecurity,
      })
      if (error) throw error
      if (!data?.success) throw new Error(data?.message || 'Failed to save email alert settings.')
      setEmailAlertMsg({ type: 'success', text: 'Email alert settings saved successfully.' })
    } catch (err: unknown) {
      const e = err as Error
      setEmailAlertMsg({ type: 'error', text: e.message || 'Could not save email alert settings.' })
    } finally {
      setSavingEmailAlerts(false)
    }
  }

  const handleSendTestEmailAlert = async () => {
    if (!isSuperAdmin) return
    setSendingTestEmail(true)
    setEmailAlertMsg(null)
    try {
      const targetEmail = emailAlertRecipient.trim() || currentUser?.email || ''
      const { data, error } = await supabase.functions.invoke('send-admin-alert-email', {
        body: {
          is_test: true,
          category: 'test',
          subject: 'JAMBStar Test Email Audit Alert',
          summary: 'This is a test audit notification triggered from the JAMBStar Super Admin Portal.',
          recipient_email: targetEmail,
          details: {
            'Triggered By': currentUser?.email || 'Super Admin',
            'Recipient': targetEmail || 'Default Super Admin',
            'Platform': 'JAMBStar (jambstar.tech)',
          },
        },
      })
      if (error) throw error
      if (data?.status === 'sent') {
        setEmailAlertMsg({
          type: 'success',
          text: `Test email sent via ${data.provider} to ${data.recipient}!`,
        })
      } else if (data?.status === 'skipped') {
        setEmailAlertMsg({
          type: 'error',
          text: data.message || 'No RESEND_API_KEY or BREVO_API_KEY secret configured yet.',
        })
      } else {
        setEmailAlertMsg({
          type: 'error',
          text: data?.error || 'Failed to send test email. Check Recent Email Delivery Logs below.',
        })
      }
      fetchEmailAlertSettingsAndLogs()
    } catch (err: unknown) {
      const e = err as Error
      setEmailAlertMsg({ type: 'error', text: e.message || 'Could not invoke send-admin-alert-email.' })
    } finally {
      setSendingTestEmail(false)
    }
  }

  const handleToggleAutoApproveOrg = async () => {
    if (!isSuperAdmin) return
    const nextVal = !autoApproveOrgSignup
    setSavingAutoApproveOrg(true)
    try {
      const res = await updateSystemSettings({ auto_approve_org_signup: nextVal })
      if (!res.success) throw new Error(res.error || 'Failed to update setting.')
      setAutoApproveOrgSignup(nextVal)
      setProfileActionMsg({
        type: 'success',
        text: `Auto-Approve Organization Sign-Ups is now ${nextVal ? 'ON' : 'OFF'}.`,
      })
      setTimeout(() => setProfileActionMsg(null), 4000)
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: e.message })
    } finally {
      setSavingAutoApproveOrg(false)
    }
  }

  const handleReviewPartnerApp = async (
    app: PartnerApplicationRow,
    decision: 'approved' | 'rejected'
  ) => {
    if (!canManagePartners) return
    let adminNote: string | null = null
    if (decision === 'rejected') {
      const reason = window.prompt('Optional rejection reason for the applicant:', 'Does not meet partner criteria at this time')
      if (reason === null) return
      adminNote = reason
    }

    const customRateRaw = appReviewRate[app.id]
    const parsedRate = customRateRaw ? Number(customRateRaw) : null
    const selectedMode =
      app.requested_tier === 'coaching_center'
        ? appReviewMode[app.id] || app.preferred_settlement_mode || 'online_code'
        : null

    setPartnerActionId(app.id)
    try {
      const { data, error } = await supabase.rpc('review_partner_application', {
        p_application_id: app.id,
        p_decision: decision,
        p_custom_rate: parsedRate && !isNaN(parsedRate) ? parsedRate : null,
        p_settlement_mode: selectedMode,
        p_admin_note: adminNote,
      })

      if (error) throw error
      if (!data?.success) throw new Error(data?.message || 'Failed to review application.')

      setProfileActionMsg({
        type: 'success',
        text: `Partner application for ${app.organization_or_brand_name} ${decision}.`,
      })
      setTimeout(() => setProfileActionMsg(null), 4000)
      await Promise.all([fetchAdminMonetizationData(), fetchProfiles()])
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: e.message })
    } finally {
      setPartnerActionId(null)
    }
  }

  const handleProcessBulkBatch = async (
    batch: BulkSettlementBatchRow,
    decision: 'approved' | 'rejected'
  ) => {
    if (!canManagePartners) return
    let note: string | null = null
    if (decision === 'approved') {
      if (
        !window.confirm(
          `Approve bulk batch for ${batch.organization_name || batch.center_email}? This will immediately upgrade ${batch.student_count} eligible student(s) to Pro.`
        )
      ) {
        return
      }
    } else {
      const reason = window.prompt('Enter rejection reason (e.g. Receipt not found in bank statement):', 'Bank transfer receipt could not be verified')
      if (reason === null) return
      note = reason
    }

    setPartnerActionId(batch.id)
    try {
      const { data, error } = await supabase.rpc('admin_process_bulk_cash_batch', {
        p_batch_id: batch.id,
        p_decision: decision,
        p_admin_note: note,
      })

      if (error) throw error
      if (!data?.success) throw new Error(data?.message || 'Failed to process batch.')

      setProfileActionMsg({
        type: 'success',
        text:
          decision === 'approved'
            ? `🏫 Bulk batch approved! ${data.upgraded_count ?? 0} student account(s) upgraded to Pro.`
            : 'Bulk settlement batch rejected.',
      })
      setTimeout(() => setProfileActionMsg(null), 5000)
      await Promise.all([fetchAdminMonetizationData(), fetchProfiles()])
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: e.message })
    } finally {
      setPartnerActionId(null)
    }
  }

  const handleSaveDirectPartnerSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canManagePartners || !directPartnerEdit) return
    setSavingDirectPartner(true)
    try {
      const rateNum = directPartnerEdit.customRate.trim()
        ? Number(directPartnerEdit.customRate)
        : null
      const { data, error } = await supabase.rpc('admin_update_account_partner_settings', {
        p_user_id: directPartnerEdit.userId,
        p_account_label: directPartnerEdit.accountLabel,
        p_partner_tier: directPartnerEdit.partnerTier,
        p_custom_rate: rateNum && !isNaN(rateNum) ? rateNum : null,
        p_settlement_mode:
          directPartnerEdit.partnerTier === 'coaching_center'
            ? directPartnerEdit.settlementMode
            : null,
        p_organization_name:
          directPartnerEdit.accountLabel === 'organization'
            ? directPartnerEdit.orgName.trim() || null
            : null,
      })

      if (error) throw error
      if (!data?.success) throw new Error(data?.message || 'Failed to update partner settings.')

      setProfileActionMsg({
        type: 'success',
        text: `Updated account label & partner settings for ${directPartnerEdit.name}.`,
      })
      setDirectPartnerEdit(null)
      setTimeout(() => setProfileActionMsg(null), 4000)
      await fetchProfiles()
    } catch (err: unknown) {
      const errObj = err as Error
      setProfileActionMsg({ type: 'error', text: errObj.message })
    } finally {
      setSavingDirectPartner(false)
    }
  }

  const handleRejectPayout = async (payout: PayoutRow) => {
    const reason = window.prompt('Please enter a rejection reason (this will be noted on the payout):', 'Account details could not be processed')
    if (reason === null) return

    setPayoutProcessingId(payout.id)
    try {
      const nowIso = new Date().toISOString()
      const { data, error } = await supabase.rpc('admin_process_payout', {
        p_payout_id: payout.id,
        p_action: 'reject',
        p_notes: reason,
      })

      if (error) throw error
      if (data && data.success === false) {
        throw new Error(data.message || 'Failed to reject payout')
      }

      setAdminPayouts((prev) =>
        prev.map((p) =>
          p.id === payout.id
            ? { ...p, status: 'rejected', notes: reason, processed_at: nowIso }
            : p
        )
      )
      setProfileActionMsg({
        type: 'success',
        text: `Payout rejected and ₦${payout.amount.toLocaleString()} refunded to candidate wallet.`,
      })
      setTimeout(() => setProfileActionMsg(null), 4000)
      fetchAdminMonetizationData()
    } catch (err: unknown) {
      const e = err as Error
      setProfileActionMsg({ type: 'error', text: `Failed to reject payout: ${e.message}` })
    } finally {
      setPayoutProcessingId(null)
    }
  }

  // ---------------------------------------------------------------------------
  // Super Admin: Bulk Wipe Question Bank for Subject
  // ---------------------------------------------------------------------------
  const activeSubject = subjects.find((s) => s.id === selectedSubjectId)

  const handleBulkWipeSubjectQuestions = async () => {
    if (!isSuperAdmin) {
      setQuestionActionMsg({ type: 'error', text: 'Unauthorized: Only Super Admins can perform bulk wipe.' })
      return
    }

    if (!activeSubject) return
    if (wipeConfirmationInput.trim().toLowerCase() !== activeSubject.name.toLowerCase()) {
      setQuestionActionMsg({
        type: 'error',
        text: `Confirmation mismatch. You must type "${activeSubject.name}" exactly to confirm wipe.`,
      })
      return
    }

    setWipingSubject(true)
    setQuestionActionMsg(null)

    try {
      const { error } = await supabase
        .from('questions')
        .delete()
        .eq('subject_id', selectedSubjectId)

      if (error) throw error

      setQuestions([])
      await fetchExactSubjectCounts()
      setShowBulkWipeModal(false)
      setWipeConfirmationInput('')
      setQuestionActionMsg({
        type: 'success',
        text: `All questions for "${activeSubject.name}" have been permanently wiped.`,
      })
    } catch (err: unknown) {
      const e = err as Error
      setQuestionActionMsg({ type: 'error', text: `Failed to wipe questions: ${e.message}` })
    } finally {
      setWipingSubject(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Single Question Management (Add, Edit, Delete)
  // ---------------------------------------------------------------------------

  const handleOpenAddQuestionModal = () => {
    setEditingQuestionId(null)
    setNewTopicName('')
    setNewQuestionText('')
    setNewOptionA('')
    setNewOptionB('')
    setNewOptionC('')
    setNewOptionD('')
    setNewExplanation('')
    setNewExamYear('2024')
    setNewImageUrl('')
    if (selectedSubjectId) {
      setNewSubjectId(selectedSubjectId)
    }
    setShowAddQuestionModal(true)
  }

  const handleOpenEditQuestionModal = (q: Question) => {
    setEditingQuestionId(q.id)
    setNewSubjectId(q.subject_id)
    setNewTopicName(q.topic?.name || (q.topic_id ? topicMap[q.topic_id] : '') || '')
    setNewQuestionText(q.question_text)
    setNewOptionA(q.option_a)
    setNewOptionB(q.option_b)
    setNewOptionC(q.option_c)
    setNewOptionD(q.option_d)
    setNewCorrectOption(q.correct_option)
    setNewExplanation(q.explanation || '')
    setNewExamYear(q.exam_year ? String(q.exam_year) : '')
    setNewImageUrl(q.image_url || '')
    setShowAddQuestionModal(true)
  }

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault()
    setQuestionActionMsg(null)

    if (!newSubjectId || !newQuestionText.trim() || !newOptionA || !newOptionB || !newOptionC || !newOptionD) {
      setQuestionActionMsg({ type: 'error', text: 'Please fill in all required question and option fields.' })
      return
    }

    setSubmittingQuestion(true)
    try {
      let resolvedTopicId: string | null = null
      if (newTopicName.trim()) {
        const cleanTopic = newTopicName.trim()
        const existingTopic = topics.find(
          (t) => t.subject_id === newSubjectId && t.name.toLowerCase() === cleanTopic.toLowerCase()
        )
        if (existingTopic) {
          resolvedTopicId = existingTopic.id
        } else {
          try {
            const { data: newTop } = await supabase
              .from('topics')
              .insert({ subject_id: newSubjectId, name: cleanTopic })
              .select('id, subject_id, name')
              .single()
            if (newTop) {
              resolvedTopicId = newTop.id
              setTopics((prev) => [...prev, newTop as Topic])
              setTopicMap((prev) => ({ ...prev, [newTop.id]: newTop.name }))
            }
          } catch {
            // graceful fallback if topics table not created yet
          }
        }
      }

      const questionPayload = {
        subject_id: newSubjectId,
        topic_id: resolvedTopicId,
        question_text: newQuestionText.trim(),
        option_a: newOptionA.trim(),
        option_b: newOptionB.trim(),
        option_c: newOptionC.trim(),
        option_d: newOptionD.trim(),
        correct_option: newCorrectOption,
        explanation: newExplanation.trim() || null,
        exam_year: newExamYear ? parseInt(newExamYear, 10) : null,
        image_url: newImageUrl.trim() || null,
      }

      if (editingQuestionId) {
        const { data, error } = await supabase
          .from('questions')
          .update(questionPayload)
          .eq('id', editingQuestionId)
          .select()
          .single()

        if (error) throw error

        if (data) {
          setQuestions((prev) =>
            prev.map((q) => (q.id === editingQuestionId ? (data as Question) : q))
          )
        }
        await fetchExactSubjectCounts()
        setQuestionActionMsg({ type: 'success', text: 'Question updated successfully!' })
      } else {
        const { data, error } = await supabase
          .from('questions')
          .insert(questionPayload)
          .select()
          .single()

        if (error) throw error

        if (data && data.subject_id === selectedSubjectId) {
          setQuestions((prev) => [data as Question, ...prev])
        }
        await fetchExactSubjectCounts()
        setQuestionActionMsg({ type: 'success', text: 'New question successfully added to question bank!' })
      }

      // Reset form
      setEditingQuestionId(null)
      setNewTopicName('')
      setNewQuestionText('')
      setNewOptionA('')
      setNewOptionB('')
      setNewOptionC('')
      setNewOptionD('')
      setNewExplanation('')
      setNewImageUrl('')
      setShowAddQuestionModal(false)
    } catch (err: unknown) {
      const e = err as Error
      setQuestionActionMsg({ type: 'error', text: `Error saving question: ${e.message}` })
    } finally {
      setSubmittingQuestion(false)
    }
  }

  const handleDeleteQuestion = async (questionId: string) => {
    if (!window.confirm('Are you sure you want to delete this question? This cannot be undone.')) return
    setQuestionActionMsg(null)
    try {
      const { error } = await supabase
        .from('questions')
        .delete()
        .eq('id', questionId)

      if (error) throw error

      setQuestions((prev) => prev.filter((q) => q.id !== questionId))
      await fetchExactSubjectCounts()
      setQuestionActionMsg({ type: 'success', text: 'Question deleted successfully.' })
    } catch (err: unknown) {
      const e = err as Error
      setQuestionActionMsg({ type: 'error', text: `Failed to delete question: ${e.message}` })
    }
  }

  // ---------------------------------------------------------------------------
  // CSV Export Engine (11 Columns with Topic & Exam Year)
  // ---------------------------------------------------------------------------
  const handleExportCSV = () => {
    const subjName = activeSubject?.name || 'Subject'

    const headers = [
      'Subject',
      'Topic',
      'Question Text',
      'Option A',
      'Option B',
      'Option C',
      'Option D',
      'Correct Option',
      'Explanation',
      'Exam Year',
      'Image URL',
    ]

    const escapeCSV = (val: string | number | null | undefined): string => {
      if (val === null || val === undefined) return ''
      const str = String(val)
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`
      }
      return str
    }

    const rows = questions.map((q) => {
      const topicName = q.topic?.name || (q.topic_id ? topicMap[q.topic_id] : '') || ''
      return [
        escapeCSV(subjName),
        escapeCSV(topicName),
        escapeCSV(q.question_text),
        escapeCSV(q.option_a),
        escapeCSV(q.option_b),
        escapeCSV(q.option_c),
        escapeCSV(q.option_d),
        escapeCSV(q.correct_option),
        escapeCSV(q.explanation || ''),
        escapeCSV(q.exam_year || ''),
        escapeCSV(q.image_url || ''),
      ]
    })

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute(
      'download',
      `${subjName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_questions.csv`
    )
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // ---------------------------------------------------------------------------
  // Robust CSV Parsing & Subject Mapping Engine
  // ---------------------------------------------------------------------------
  // State-machine single-line parser respecting double quotes and escaped quotes ("")
  const parseCSVLine = (line: string): string[] => {
    const fields: string[] = []
    let current = ''
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
      const char = line[i]

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          // Escaped double quote inside quoted field ("")
          current += '"'
          i++
        } else {
          // Toggle quote state
          inQuotes = !inQuotes
        }
      } else if (char === ',' && !inQuotes) {
        fields.push(current.trim())
        current = ''
      } else {
        current += char
      }
    }

    fields.push(current.trim())
    return fields
  }

  const parseCSVRows = (text: string): string[][] => {
    if (!text || text.trim().length === 0) return []

    // Strip UTF-8 Byte Order Mark (BOM) if present (common in Excel exports)
    const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text

    // Universal Line Endings: handle both Windows (\r\n) and Unix (\n) line endings
    const rawLines = cleanText.split(/\r?\n/)
    const assembledLines: string[] = []
    let currentLine = ''
    let insideQuotes = false

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i]
      if (insideQuotes) {
        currentLine += '\n' + line
      } else {
        currentLine = line
      }

      // Count double quotes to check if quotes are balanced
      let quoteCount = 0
      for (let j = 0; j < currentLine.length; j++) {
        if (currentLine[j] === '"') {
          quoteCount++
        }
      }
      insideQuotes = quoteCount % 2 !== 0

      if (!insideQuotes) {
        // Clean Empty Rows: filter out completely empty or blank lines
        if (currentLine.trim().length > 0) {
          assembledLines.push(currentLine)
        }
        currentLine = ''
      }
    }

    // Capture any trailing row content
    if (currentLine.trim().length > 0) {
      assembledLines.push(currentLine)
    }

    // Parse each assembled line using the state-machine line parser
    const rows: string[][] = []
    for (const rowText of assembledLines) {
      const cols = parseCSVLine(rowText)
      // Clean Empty Rows: Ensure row has content and is not completely empty
      if (cols.length > 0 && cols.some((col) => col.trim().length > 0)) {
        rows.push(cols)
      }
    }

    return rows
  }

  const findSubjectMatch = (rawSubject: string): Subject | null => {
    if (!rawSubject || subjects.length === 0) return null
    const clean = rawSubject.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!clean) return null

    // 1. Exact name or code match
    const exact = subjects.find(
      (s) =>
        s.name.toLowerCase().replace(/[^a-z0-9]/g, '') === clean ||
        s.code.toLowerCase().replace(/[^a-z0-9]/g, '') === clean
    )
    if (exact) return exact

    // 2. Comprehensive Nigerian UTME Subject Alias Map (handles common naming variations)
    const ALIAS_MAP: Record<string, string[]> = {
      useofenglish: ['english', 'useofeng', 'eng', 'generalenglish', 'useofenglishlanguage', 'englishlanguage', 'englang'],
      mathematics: ['maths', 'math', 'mth', 'generalmaths', 'generalmathematics', 'puremaths'],
      physics: ['phy', 'phys', 'physicsutme'],
      chemistry: ['chem', 'chm'],
      biology: ['bio', 'biol'],
      economics: ['econ', 'eco'],
      government: ['gov', 'govt'],
      literatureinenglish: ['literature', 'lit', 'litineng', 'englishlit', 'englishliterature'],
      commerce: ['comm', 'com'],
      principlesofaccounts: ['accounting', 'accounts', 'account', 'acc', 'financialaccounting', 'principlesofaccounting'],
      agriculturalscience: ['agric', 'agricscience', 'agr', 'agriculture'],
      christianreligiousknowledge: ['crk', 'crs', 'christianreligiousexamination', 'christianreligiousstudies', 'christianreligion', 'crstudies'],
    }

    for (const s of subjects) {
      const sNorm = s.name.toLowerCase().replace(/[^a-z0-9]/g, '')
      const aliases = ALIAS_MAP[sNorm] || []
      if (aliases.includes(clean)) {
        return s
      }
    }

    // 3. Contains match
    const contains = subjects.find((s) => {
      const sClean = s.name.toLowerCase().replace(/[^a-z0-9]/g, '')
      return sClean.includes(clean) || clean.includes(sClean)
    })
    return contains || null
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setCsvFileName(file.name)
    setBulkError(null)
    setParsingCsv(true)

    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string
        const rawRows = parseCSVRows(text)

        if (rawRows.length < 2) {
          setBulkError('The uploaded CSV file is empty or missing data rows.')
          setParsedQuestions([])
          setParsingCsv(false)
          return
        }

        const headerRow = rawRows[0]
        const colCount = headerRow.length
        const is11Col = colCount >= 11 || (colCount >= 10 && headerRow.some((h) => h.toLowerCase().includes('topic')))
        const is9Col = !is11Col && (colCount === 9 || colCount === 10)

        if (!is11Col && !is9Col) {
          setBulkError(
            `Expected 11 columns in CSV header (Subject, Topic, Question Text, Option A, Option B, Option C, Option D, Correct Option, Explanation, Exam Year, Image URL), but found ${colCount}.`
          )
          setParsedQuestions([])
          setParsingCsv(false)
          return
        }

        const parsed: ParsedCSVQuestion[] = []

        for (let i = 1; i < rawRows.length; i++) {
          const r = rawRows[i]
          // Clean Empty Rows: skip rows that are completely empty
          if (r.length === 0 || r.every((c) => c.trim() === '')) continue

          // Pad row to ensure minimum columns
          const requiredCols = is11Col ? 11 : 9
          while (r.length < requiredCols) {
            r.push('')
          }

          const rowNum = i + 1

          let rawSubject = ''
          let rawTopic = ''
          let questionText = ''
          let optionA = ''
          let optionB = ''
          let optionC = ''
          let optionD = ''
          let rawCorrect = ''
          let explanation = ''
          let rawYear = ''
          let rawImageUrl = ''

          if (is11Col) {
            rawSubject = (r[0] || '').trim()
            rawTopic = (r[1] || '').trim()
            questionText = (r[2] || '').trim()
            optionA = (r[3] || '').trim()
            optionB = (r[4] || '').trim()
            optionC = (r[5] || '').trim()
            optionD = (r[6] || '').trim()
            rawCorrect = (r[7] || '').trim().toUpperCase()
            explanation = (r[8] || '').trim()
            rawYear = (r[9] || '').trim()
            rawImageUrl = (r[10] || '').trim()
          } else {
            // Legacy 9-column fallback
            rawSubject = (r[0] || '').trim()
            rawTopic = 'General'
            questionText = (r[1] || '').trim()
            optionA = (r[2] || '').trim()
            optionB = (r[3] || '').trim()
            optionC = (r[4] || '').trim()
            optionD = (r[5] || '').trim()
            rawCorrect = (r[6] || '').trim().toUpperCase()
            explanation = (r[7] || '').trim()
            rawYear = ''
            rawImageUrl = (r[8] || '').trim()
          }

          const imageUrl = rawImageUrl === '' ? null : rawImageUrl
          const parsedYear = rawYear && !isNaN(parseInt(rawYear, 10)) ? parseInt(rawYear, 10) : null
          const topicName = rawTopic || 'General'

          const matchedSub = findSubjectMatch(rawSubject)

          let isValid = true
          let validationError = ''

          if (!matchedSub) {
            isValid = false
            validationError = `Subject "${rawSubject}" could not be mapped to any registered subject.`
          } else if (!questionText) {
            isValid = false
            validationError = 'Question text cannot be blank.'
          } else if (!optionA || !optionB || !optionC || !optionD) {
            isValid = false
            validationError = 'All 4 options (A, B, C, D) are required.'
          } else if (!['A', 'B', 'C', 'D'].includes(rawCorrect)) {
            isValid = false
            validationError = `Invalid correct option "${rawCorrect}". Must be A, B, C, or D.`
          }

          parsed.push({
            rowNumber: rowNum,
            rawSubject,
            subjectId: matchedSub ? matchedSub.id : null,
            subjectName: matchedSub ? matchedSub.name : 'Unknown Subject',
            rawTopic,
            topicName,
            topicId: null,
            questionText,
            optionA,
            optionB,
            optionC,
            optionD,
            correctOption: (['A', 'B', 'C', 'D'].includes(rawCorrect) ? rawCorrect : '') as
              | 'A'
              | 'B'
              | 'C'
              | 'D'
              | '',
            explanation,
            examYear: parsedYear,
            imageUrl,
            isValid,
            validationError,
          })
        }

        setParsedQuestions(parsed)
      } catch (err: unknown) {
        const e = err as Error
        setBulkError(`Failed to parse CSV file: ${e.message}`)
      } finally {
        setParsingCsv(false)
      }
    }
    reader.readAsText(file)
  }

  const handleBatchInsertQuestions = async () => {
    const validQuestions = parsedQuestions.filter((q) => q.isValid && q.subjectId)
    if (validQuestions.length === 0) {
      setBulkError('No valid questions available to import.')
      return
    }

    setUploadingCsv(true)
    setBulkError(null)

    try {
      // -----------------------------------------------------------------------
      // Pass 1: Two-Pass Batch Topic Resolution & Upsert
      // -----------------------------------------------------------------------
      // Lookup key: `${subject_id}::${topic_name.toLowerCase()}` -> topic_id
      const topicLookup = new Map<string, string>()

      // Extract unique (subjectId, topicName) pairs across all valid questions
      const topicPairsMap = new Map<string, { subjectId: string; topicName: string }>()
      for (const q of validQuestions) {
        const tName = (q.topicName || q.rawTopic || '').trim()
        if (q.subjectId && tName) {
          const key = `${q.subjectId}::${tName.toLowerCase()}`
          if (!topicPairsMap.has(key)) {
            topicPairsMap.set(key, { subjectId: q.subjectId, topicName: tName })
          }
        }
      }

      const uniqueSubjectIds = Array.from(new Set(validQuestions.map((q) => q.subjectId!)))

      // Query existing topics for these subjects
      let topicsTableAvailable = true
      try {
        const { data: existingTopics, error: fetchTopicsErr } = await supabase
          .from('topics')
          .select('id, subject_id, name')
          .in('subject_id', uniqueSubjectIds)

        if (fetchTopicsErr) {
          if (fetchTopicsErr.code === 'PGRST205' || fetchTopicsErr.message?.includes('schema cache')) {
            console.warn('[Admin] topics table does not exist in schema cache yet. Questions will be inserted without topic_id.')
            topicsTableAvailable = false
          } else {
            throw fetchTopicsErr
          }
        } else if (existingTopics) {
          for (const t of existingTopics) {
            const key = `${t.subject_id}::${t.name.trim().toLowerCase()}`
            topicLookup.set(key, t.id)
          }
        }
      } catch (err) {
        console.warn('[Admin] Could not query topics table:', err)
        topicsTableAvailable = false
      }

      // If topics table is available, batch insert any missing topics
      if (topicsTableAvailable && topicPairsMap.size > 0) {
        const missingTopics: { subject_id: string; name: string }[] = []
        for (const [key, pair] of topicPairsMap.entries()) {
          if (!topicLookup.has(key)) {
            missingTopics.push({
              subject_id: pair.subjectId,
              name: pair.topicName,
            })
          }
        }

        if (missingTopics.length > 0) {
          const { data: insertedTopics, error: insertTopicsErr } = await supabase
            .from('topics')
            .insert(missingTopics)
            .select('id, subject_id, name')

          if (insertTopicsErr) {
            console.warn('[Admin] Topic batch insert conflict or error, re-fetching topics:', insertTopicsErr.message)
            const { data: refetched } = await supabase
              .from('topics')
              .select('id, subject_id, name')
              .in('subject_id', uniqueSubjectIds)
            if (refetched) {
              for (const t of refetched) {
                const key = `${t.subject_id}::${t.name.trim().toLowerCase()}`
                topicLookup.set(key, t.id)
              }
            }
          } else if (insertedTopics) {
            for (const t of insertedTopics) {
              const key = `${t.subject_id}::${t.name.trim().toLowerCase()}`
              topicLookup.set(key, t.id)
            }
          }
        }
      }

      // -----------------------------------------------------------------------
      // Pass 2: Map Questions with topic_id and Batch Insert in Chunks of 200
      // -----------------------------------------------------------------------
      const rowsToInsert = validQuestions.map((q) => {
        const tName = (q.topicName || q.rawTopic || '').trim()
        const topicKey = q.subjectId && tName ? `${q.subjectId}::${tName.toLowerCase()}` : null
        const resolvedTopicId = topicKey && topicLookup.has(topicKey) ? topicLookup.get(topicKey) : null

        return {
          subject_id: q.subjectId!,
          topic_id: resolvedTopicId || null,
          question_text: q.questionText.trim(),
          option_a: q.optionA.trim(),
          option_b: q.optionB.trim(),
          option_c: q.optionC.trim(),
          option_d: q.optionD.trim(),
          correct_option: q.correctOption as 'A' | 'B' | 'C' | 'D',
          explanation: q.explanation.trim() || null,
          exam_year: q.examYear ?? null,
          image_url: q.imageUrl ? q.imageUrl.trim() || null : null,
        }
      })

      const CHUNK_SIZE = 200
      for (let i = 0; i < rowsToInsert.length; i += CHUNK_SIZE) {
        const chunk = rowsToInsert.slice(i, i + CHUNK_SIZE)
        const { error: insertErr } = await supabase.from('questions').insert(chunk)
        if (insertErr) throw insertErr
      }

      setQuestionActionMsg({
        type: 'success',
        text: `Batch upload successful! Added ${rowsToInsert.length} questions across ${topicPairsMap.size} topics to the database.`,
      })

      // Refresh topics and questions
      await fetchTopics()
      if (selectedSubjectId) {
        fetchQuestions(selectedSubjectId)
      }
      await fetchExactSubjectCounts()

      setShowBulkUploadModal(false)
      setParsedQuestions([])
      setCsvFileName('')
    } catch (err: unknown) {
      const e = err as Error
      setBulkError(`Database error during batch insert: ${e.message}`)
    } finally {
      setUploadingCsv(false)
    }
  }

  const handleDownloadTemplate = () => {
    const headers =
      'Subject,Topic,Question Text,Option A,Option B,Option C,Option D,Correct Option,Explanation,Exam Year,Image URL\n'
    const sample =
      headers +
      'Use of English,Vowel Sounds,"Which word has the same vowel sound as ""feet""?",Beat,Bit,Bet,Bait,A,"The letters ee in feet represent the long /i:/ vowel sound, identical to ea in beat.",2024,\n' +
      'Mathematics,Algebra,"Solve for x: 3x - 7 = 14.",5,7,9,11,B,"Add 7: 3x = 21, then divide by 3: x = 7.",2023,\n' +
      'Physics,Electricity,"What is the SI unit of electrical resistance?",Watt,Volt,Ohm,Ampere,C,"Resistance is measured in Ohms (Ω).",2024,https://images.unsplash.com/photo-1632571401005-458e9d244591\n' +
      'Chemistry,Inorganic Chemistry,"What is the chemical formula for ordinary table salt?",HCl,NaCl,NaOH,KCl,B,"Sodium chloride is NaCl.",2022,\n' +
      'Biology,Cell Biology,"Which organelle is known as the powerhouse of the cell?",Nucleus,Mitochondria,Ribosome,Chloroplast,B,"Mitochondria produce cellular energy (ATP) through aerobic respiration.",2024,\n' +
      'Economics,Market Structures,"In which market structure are there many buyers and sellers selling identical products?",Monopoly,Oligopoly,Perfect Competition,Monopsony,C,"Under perfect competition, firms sell homogeneous goods with free entry and exit.",2023,\n'

    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', 'jambstar_topic_questions_template.csv')
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // ---------------------------------------------------------------------------
  // Super Admin: Global CBT Settings Save / Reset
  // ---------------------------------------------------------------------------
  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault()
    if (!isSuperAdmin) return

    const updated: CBTSettings = {
      ...cbtSettings,
      lastUpdated: new Date().toISOString(),
    }
    localStorage.setItem('jambstar_cbt_settings', JSON.stringify(updated))
    setCbtSettings(updated)
    setSettingsSavedMsg('Global CBT exam configuration saved successfully! Quiz timers and rules are updated.')
    setTimeout(() => setSettingsSavedMsg(null), 4500)
  }

  const handleResetSettings = () => {
    if (!isSuperAdmin) return
    const defaults: CBTSettings = {
      examDuration: 120,
      passingThreshold: 50,
      questionsPerSubject: 40,
      lastUpdated: new Date().toISOString(),
    }
    localStorage.setItem('jambstar_cbt_settings', JSON.stringify(defaults))
    setCbtSettings(defaults)
    setSettingsSavedMsg('Settings reset to default JAMB UTME specifications (120 mins, 50% pass mark, 40 questions/subject).')
    setTimeout(() => setSettingsSavedMsg(null), 4500)
  }

  // ---------------------------------------------------------------------------
  // Super Admin & Authorized Staff: System Maintenance Management
  // ---------------------------------------------------------------------------
  const handleSaveMaintenance = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canManageMaintenance) {
      setMaintenanceActionMsg({
        type: 'error',
        text: 'Unauthorized: You do not have permission to modify system maintenance settings.',
      })
      return
    }

    setSavingMaintenance(true)
    setMaintenanceActionMsg(null)

    try {
      const res = await updateSystemSettings({
        is_maintenance: maintenanceSettings.is_maintenance,
        maintenance_message: maintenanceSettings.maintenance_message.trim(),
        maintenance_auto_on_at: maintenanceSettings.maintenance_auto_on_at || null,
        maintenance_auto_off_at: maintenanceSettings.maintenance_auto_off_at || null,
      })

      if (!res.success) {
        throw new Error(res.error || 'Failed to update system maintenance settings.')
      }

      setMaintenanceActionMsg({
        type: 'success',
        text: `System maintenance settings successfully updated. ${
          maintenanceSettings.is_maintenance
            ? 'Maintenance mode is now ACTIVE. Candidate access is restricted.'
            : 'System is ONLINE. Candidate access is fully restored.'
        }`,
      })
      setTimeout(() => setMaintenanceActionMsg(null), 6000)
    } catch (err: unknown) {
      const error = err as Error
      setMaintenanceActionMsg({ type: 'error', text: error.message })
    } finally {
      setSavingMaintenance(false)
    }
  }

  // Quick Presets: set target date to now + minutes
  const handleSetMaintenancePreset = useCallback((field: 'on' | 'off', minutes: number | null) => {
    const key = field === 'on' ? 'maintenance_auto_on_at' : 'maintenance_auto_off_at'
    if (minutes === null) {
      setMaintenanceSettings((prev) => ({ ...prev, [key]: null }))
      return
    }
    const targetDate = new Date(Date.now() + minutes * 60 * 1000)
    setMaintenanceSettings((prev) => ({ ...prev, [key]: targetDate.toISOString() }))
  }, [])

  // Delta fine-tuning: shifts existing datetime by deltaMinutes (positive or negative)
  // If empty, starts from now + deltaMinutes
  const handleDeltaAdjust = useCallback((field: 'on' | 'off', deltaMinutes: number) => {
    const key = field === 'on' ? 'maintenance_auto_on_at' : 'maintenance_auto_off_at'
    const currentVal = maintenanceSettings[key]
    const baseTime = currentVal ? new Date(currentVal).getTime() : Date.now()
    const targetDate = new Date(baseTime + deltaMinutes * 60 * 1000)
    setMaintenanceSettings((prev) => ({ ...prev, [key]: targetDate.toISOString() }))
  }, [maintenanceSettings])

  // ---------------------------------------------------------------------------
  // Filtered & Paginated Questions for Question Bank Tab
  // ---------------------------------------------------------------------------
  const availableYears = useMemo(() => {
    const set = new Set<string>()
    questions.forEach((q) => {
      if (q.exam_year) set.add(String(q.exam_year))
    })
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [questions])

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const qText = q.question_text.toLowerCase()
      const qExp = (q.explanation || '').toLowerCase()
      const search = questionSearch.trim().toLowerCase()

      const matchesSearch =
        search === '' || qText.includes(search) || qExp.includes(search)

      const matchesYear =
        examYearFilter === 'All' ||
        (examYearFilter === 'Unspecified' && !q.exam_year) ||
        String(q.exam_year) === examYearFilter

      return matchesSearch && matchesYear
    })
  }, [questions, questionSearch, examYearFilter])

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / questionsPerPage))
  const paginatedQuestions = useMemo(() => {
    const start = (currentPage - 1) * questionsPerPage
    return filteredQuestions.slice(start, start + questionsPerPage)
  }, [filteredQuestions, currentPage, questionsPerPage])

  // ---------------------------------------------------------------------------
  // Filtered Users for User Management Tab
  // ---------------------------------------------------------------------------
  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      const matchesSearch =
        (p.full_name || '').toLowerCase().includes(userSearch.toLowerCase()) ||
        p.id.toLowerCase().includes(userSearch.toLowerCase())
      const matchesTrack = trackFilter === 'All' || p.track === trackFilter
      const matchesRole = roleFilter === 'All' || p.role === roleFilter
      return matchesSearch && matchesTrack && matchesRole
    })
  }, [profiles, userSearch, trackFilter, roleFilter])

  // Quick grant search candidates (students only)
  const quickGrantCandidates = useMemo(() => {
    if (!quickGrantSearch.trim()) return []
    const term = quickGrantSearch.toLowerCase()
    return profiles
      .filter(
        (p) =>
          p.role === 'student' &&
          ((p.full_name || '').toLowerCase().includes(term) || p.id.toLowerCase().includes(term))
      )
      .slice(0, 5)
  }, [profiles, quickGrantSearch])

  // Quick Pro grant search candidates (all users by email, name, or ID)
  const proGrantCandidates = useMemo(() => {
    if (!proGrantSearch.trim()) return []
    const term = proGrantSearch.toLowerCase().trim()

    // Find any user IDs linked to tickets with this email
    const emailMatchedUserIds = new Set(
      supportTickets
        .filter((t) => (t.guest_email || '').toLowerCase().includes(term))
        .map((t) => t.user_id)
        .filter(Boolean) as string[]
    )

    return profiles
      .filter(
        (p) =>
          (p.full_name || '').toLowerCase().includes(term) ||
          p.id.toLowerCase().includes(term) ||
          (p.email || '').toLowerCase().includes(term) ||
          emailMatchedUserIds.has(p.id)
      )
      .slice(0, 6)
  }, [profiles, proGrantSearch, supportTickets])

  // Computed exact metric counts distinguishing Total System Users, Candidates, and Staff/Admins
  const totalSystemUsers = totalProfilesCount || profiles.length
  const totalCandidatesCount = useMemo(() => {
    return profiles.filter((p) => p.role === 'student').length
  }, [profiles])
  const totalAdminsCount = useMemo(() => {
    return profiles.filter((p) => p.role === 'admin' || p.role === 'super_admin').length
  }, [profiles])

  const validCount = parsedQuestions.filter((q) => q.isValid).length
  const invalidCount = parsedQuestions.filter((q) => !q.isValid).length

  // Filtered support tickets for Admin Support Inbox
  const openTicketsCount = useMemo(() => {
    return supportTickets.filter((t) => t.status === 'open').length
  }, [supportTickets])

  const filteredSupportTickets = useMemo(() => {
    return supportTickets.filter((t) => {
      const matchesStatus =
        supportStatusFilter === 'all' ? true : t.status === supportStatusFilter
      const matchesCategory =
        supportCategoryFilter === 'All' ? true : t.category === supportCategoryFilter
      const q = supportSearch.toLowerCase().trim()
      const matchesSearch =
        q === '' ||
        t.subject.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.candidate?.full_name || '').toLowerCase().includes(q) ||
        (t.guest_name || '').toLowerCase().includes(q) ||
        (t.guest_email || '').toLowerCase().includes(q)

      return matchesStatus && matchesCategory && matchesSearch
    })
  }, [supportTickets, supportStatusFilter, supportCategoryFilter, supportSearch])

  const formatTicketDate = (dateString?: string) => {
    if (!dateString) return ''
    try {
      const d = new Date(dateString)
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return dateString
    }
  }

  return (
    <div className="py-6 sm:py-8 px-3 sm:px-6 max-w-7xl mx-auto space-y-6">
      {/* ======================================================================= */}
      {/* Top Banner with RBAC Header & Role Badge                                */}
      {/* ======================================================================= */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 rounded-2xl p-6 sm:p-8 text-white shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 mb-2">
            {/* Live Role Badge */}
            {isSuperAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping"></span>
                👑 Super Admin
              </span>
            ) : isAdmin ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                🛡️ Admin / Moderator
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-gray-500/20 text-gray-300 border border-gray-500/40 shadow-xs">
                Student
              </span>
            )}

            {/* Authenticated User Name/Email */}
            <span className="text-xs text-slate-300 font-medium">
              Signed in as{' '}
              <strong className="text-white">
                {currentUser?.full_name || currentUser?.email || (loadingUser ? 'Loading...' : 'Staff Member')}
              </strong>
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            JAMBStar Administration Portal
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            {isSuperAdmin
              ? 'Full Super Admin access enabled. Manage candidate roles, configure global CBT rules, review analytics, and curate past questions.'
              : 'Admin access active. Manage and edit UTME past question banks and view platform performance metrics.'}
          </p>
        </div>

        {/* Top Summary Metrics: Total Users, Candidates, Staff/Admins, Questions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="bg-white/10 backdrop-blur rounded-xl p-3 border border-white/10 text-center">
            <div className="text-xl sm:text-2xl font-bold font-mono text-white">{totalSystemUsers}</div>
            <div className="text-[10px] sm:text-xs text-slate-300 uppercase tracking-wider">Total Users</div>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-xl p-3 border border-white/10 text-center">
            <div className="text-xl sm:text-2xl font-bold font-mono text-emerald-400">{totalCandidatesCount}</div>
            <div className="text-[10px] sm:text-xs text-slate-300 uppercase tracking-wider">Candidates</div>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-xl p-3 border border-white/10 text-center">
            <div className="text-xl sm:text-2xl font-bold font-mono text-teal-300">
              {totalAdminsCount}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-300 uppercase tracking-wider">Staff / Admins</div>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-xl p-3 border border-white/10 text-center">
            <div className="text-xl sm:text-2xl font-bold font-mono text-indigo-300">
              {totalQuestionsCount}
            </div>
            <div className="text-[10px] sm:text-xs text-slate-300 uppercase tracking-wider">Questions</div>
          </div>
        </div>
      </div>

      {/* ======================================================================= */}
      {/* Navigation Tabs (RBAC-Aware)                                            */}
      {/* ======================================================================= */}
      <div className="flex flex-nowrap items-center border-b border-gray-200 overflow-x-auto no-scrollbar gap-1.5 pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0 touch-pan-x max-w-full">
        {/* Tab 1: Dashboard Analytics */}
        <button
          onClick={() => setActiveTab('analytics')}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'analytics'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>📊</span>
          <span>Dashboard Analytics</span>
        </button>

        {/* Tab 2: Question Bank Editor */}
        <button
          onClick={() => setActiveTab('questions')}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'questions'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>📝</span>
          <span>Question Bank</span>
          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 font-mono">
            {totalQuestionsCount}
          </span>
        </button>

        {/* Tab 3: Support Inbox (Admin & Super Admin) */}
        <button
          onClick={() => setActiveTab('support')}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'support'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>📬</span>
          <span>Support Inbox</span>
          <span
            className={`text-[11px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
              openTicketsCount > 0
                ? 'bg-amber-100 text-amber-800'
                : 'bg-gray-100 text-gray-600'
            }`}
          >
            {openTicketsCount}
          </span>
        </button>

        {/* Tab: Notice Board (Admin & Super Admin) */}
        <button
          onClick={() => setActiveTab('notices')}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'notices'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>📢</span>
          <span>Notice Board</span>
          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 font-mono">
            {notices.length}
          </span>
        </button>

        {/* Tab: Notification Automation & Templates */}
        <button
          onClick={() => {
            setActiveTab('notifications')
            if (canManageNotifications) {
              fetchNotificationTemplates()
            }
            if (isSuperAdmin) {
              fetchEmailAlertSettingsAndLogs()
            }
          }}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'notifications'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>🔔</span>
          <span>Notification Templates</span>
          {!canManageNotifications && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-mono">
              🔒
            </span>
          )}
        </button>

        {/* Tab 4: User Management (Admin & Super Admin) */}
        <button
          onClick={() => setActiveTab('users')}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'users'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>👥</span>
          <span>User Management</span>
          <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-bold font-mono">
            {totalProfilesCount || profiles.length}
          </span>
        </button>

        {/* Tab 5: Admin Access (All Admins see My Permissions; Super Admin manages Team) */}
        {isAdmin && (
          <button
            onClick={() => setActiveTab('access')}
            className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'access'
                ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <span>🛡️</span>
            <span>{isSuperAdmin ? 'Admin Access & RBAC' : 'My Permissions'}</span>
            {isSuperAdmin && (
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 font-bold font-mono">
                {profiles.filter((p) => p.role === 'admin').length}
              </span>
            )}
          </button>
        )}

        {/* Tab 4: System Settings & Maintenance (Super Admin & Authorized Staff) */}
        <button
          onClick={() => {
            setActiveTab('settings')
            fetchMaintenanceData()
          }}
          className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'settings'
              ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <span>⚙️</span>
          <span>Settings & Maintenance</span>
          {maintenanceSettings.is_maintenance && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold font-mono">
              🔴 Active
            </span>
          )}
          {!isSuperAdmin && !canManageMaintenance && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-mono">
              🔒
            </span>
          )}
        </button>

        {/* Tab 6: Monetization, Partners & Payouts (Super Admin & Authorized Staff) */}
        {(canViewMonetization || canProcessPayouts || canManagePartners) && (
          <button
            onClick={() => {
              setActiveTab('monetization')
              fetchAdminMonetizationData()
            }}
            className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'monetization'
                ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <span>💰</span>
            <span>Monetization &amp; Partners</span>
            {(adminPendingPayoutsCount + partnerApplications.filter((a) => a.status === 'pending').length + bulkBatches.filter((b) => b.status === 'pending').length) > 0 && (
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-amber-500 text-white font-bold font-mono animate-pulse">
                {adminPendingPayoutsCount + partnerApplications.filter((a) => a.status === 'pending').length + bulkBatches.filter((b) => b.status === 'pending').length}
              </span>
            )}
          </button>
        )}

        {/* Tab 7: Security & Audit Logs (Super Admin) */}
        {isSuperAdmin && (
          <button
            onClick={() => {
              setActiveTab('security')
              setSecurityAlertsViewed(true)
              fetchSecurityAuditData()
            }}
            className={`shrink-0 py-3 px-4 sm:px-5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'security'
                ? 'border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <span>🛡️</span>
            <span>Security & Audit</span>
            {suspiciousLoginCount > 0 && !securityAlertsViewed && (
              <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-bold font-mono animate-pulse">
                {suspiciousLoginCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* ======================================================================= */}
      {/* SECTION 1: DASHBOARD ANALYTICS (Admin & Super Admin)                    */}
      {/* ======================================================================= */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Analytics Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
              <div className="flex items-center justify-between text-gray-500 text-xs font-bold uppercase tracking-wider">
                <span>Total System Users</span>
                <span className="text-lg">👥</span>
              </div>
              <div className="text-3xl font-extrabold text-gray-900 mt-2 font-mono">
                {totalSystemUsers}
              </div>
              <div className="mt-2 text-xs text-gray-500 flex gap-1.5 flex-wrap">
                <span>Candidates: <strong className="text-emerald-700">{totalCandidatesCount}</strong></span>
                <span>•</span>
                <span>Staff: <strong className="text-indigo-700">{totalAdminsCount}</strong></span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
              <div className="flex items-center justify-between text-gray-500 text-xs font-bold uppercase tracking-wider">
                <span>Active Candidates</span>
                <span className="text-lg">🎓</span>
              </div>
              <div className="text-3xl font-extrabold text-emerald-700 mt-2 font-mono">
                {totalCandidatesCount}
              </div>
              <div className="mt-2 text-xs text-gray-500 flex gap-2">
                <span>Science: {profiles.filter((p) => p.role === 'student' && p.track === 'Science').length}</span>
                <span>•</span>
                <span>Arts: {profiles.filter((p) => p.role === 'student' && p.track === 'Arts').length}</span>
                <span>•</span>
                <span>Comm: {profiles.filter((p) => p.role === 'student' && p.track === 'Commercial').length}</span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
              <div className="flex items-center justify-between text-gray-500 text-xs font-bold uppercase tracking-wider">
                <span>Administrative Staff</span>
                <span className="text-lg">🛡️</span>
              </div>
              <div className="text-3xl font-extrabold text-indigo-700 mt-2 font-mono">
                {totalAdminsCount}
              </div>
              <div className="mt-2 text-xs text-gray-500">
                {profiles.filter((p) => p.role === 'super_admin').length} Super Admin(s),{' '}
                {profiles.filter((p) => p.role === 'admin').length} Admin(s)
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
              <div className="flex items-center justify-between text-gray-500 text-xs font-bold uppercase tracking-wider">
                <span>Configured Exam Time</span>
                <span className="text-lg">⏱️</span>
              </div>
              <div className="text-3xl font-extrabold text-slate-800 mt-2 font-mono">
                {cbtSettings.examDuration} <span className="text-sm font-sans font-medium text-gray-400">min</span>
              </div>
              <div className="mt-2 text-xs text-gray-500">
                Pass mark: {cbtSettings.passingThreshold}% • {cbtSettings.questionsPerSubject} Qs/subj
              </div>
            </div>
          </div>

          {/* Subject Readiness Breakdown */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-gray-900">
                  UTME Subject Question Distribution & CBT Readiness
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Standard JAMB exam requires at least 40 questions per subject bank.
                </p>
              </div>
              {loadingSubjectCounts && (
                <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                  <span>Syncing counts...</span>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[550px] text-left text-xs sm:text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Questions in Bank</th>
                    <th className="py-3 px-4">Readiness Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {subjects.map((s) => {
                    const count = subjectQuestionCounts[s.id] || 0
                    const isReady = count >= cbtSettings.questionsPerSubject
                    return (
                      <tr key={s.id} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-gray-900 flex items-center gap-2">
                          <span>{s.icon || '📖'}</span>
                          <span>{s.name}</span>
                          {s.is_compulsory && (
                            <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded font-bold">
                              Compulsory
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-gray-600">{s.code}</td>
                        <td className="py-3 px-4 font-mono font-bold text-gray-900">{count}</td>
                        <td className="py-3 px-4">
                          {isReady ? (
                            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 flex items-center gap-1 w-fit">
                              <span>✓</span>
                              <span>Ready ({count}/{cbtSettings.questionsPerSubject})</span>
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 flex items-center gap-1 w-fit">
                              <span>⚠️</span>
                              <span>Needs Questions ({count}/{cbtSettings.questionsPerSubject})</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => {
                              setSelectedSubjectId(s.id)
                              setActiveTab('questions')
                            }}
                            className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer"
                          >
                            Manage Bank →
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Track Distribution & Recent Candidates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
              <h3 className="text-sm font-bold text-gray-900 mb-3">Candidate Track Distribution</h3>
              <div className="space-y-3">
                {[
                  { name: 'Science', color: 'bg-blue-500', count: profiles.filter((p) => p.role === 'student' && p.track === 'Science').length },
                  { name: 'Arts', color: 'bg-purple-500', count: profiles.filter((p) => p.role === 'student' && p.track === 'Arts').length },
                  { name: 'Commercial', color: 'bg-amber-500', count: profiles.filter((p) => p.role === 'student' && p.track === 'Commercial').length },
                ].map((t) => {
                  const pct = totalCandidatesCount > 0 ? Math.round((t.count / totalCandidatesCount) * 100) : 0
                  return (
                    <div key={t.name}>
                      <div className="flex justify-between text-xs font-medium text-gray-700 mb-1">
                        <span>{t.name}</span>
                        <span className="font-mono">{t.count} ({pct}%)</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div className={`h-full ${t.color}`} style={{ width: `${pct}%` }}></div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
              <h3 className="text-sm font-bold text-gray-900 mb-3">Recently Registered Candidates</h3>
              <div className="divide-y divide-gray-100 text-xs">
                {profiles.slice(0, 5).map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-gray-900">{p.full_name || 'Unnamed Candidate'}</div>
                      <div className="text-[10px] text-gray-400 font-mono truncate max-w-xs">{p.id}</div>
                    </div>
                    <span className="text-[11px] font-semibold text-gray-500">{p.track}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 2: QUESTION BANK EDITOR (Admin & Super Admin)                   */}
      {/* ======================================================================= */}
      {activeTab === 'questions' && (
        <div className="space-y-4">
          {questionActionMsg && (
            <div
              className={`p-4 rounded-xl text-xs sm:text-sm flex items-center justify-between border ${
                questionActionMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-red-50 text-red-800 border-red-200'
              }`}
            >
              <span>{questionActionMsg.text}</span>
              <button
                onClick={() => setQuestionActionMsg(null)}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>
          )}

          {/* Action bar: Subject selector & Management CTAs */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-2xs flex flex-col lg:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
              {/* Subject Selector */}
              <div className="flex items-center gap-2">
                <label htmlFor="subject-select" className="text-xs font-bold uppercase text-gray-500 whitespace-nowrap">
                  Subject:
                </label>
                <select
                  id="subject-select"
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-xs sm:text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code}) - {subjectQuestionCounts[s.id] || 0} Qs
                    </option>
                  ))}
                </select>
              </div>

              {/* Exam Year Filter */}
              <div className="flex items-center gap-1.5">
                <label htmlFor="year-select" className="text-xs font-bold uppercase text-gray-500 whitespace-nowrap">
                  Year:
                </label>
                <select
                  id="year-select"
                  value={examYearFilter}
                  onChange={(e) => {
                    setExamYearFilter(e.target.value)
                    setCurrentPage(1)
                  }}
                  className="px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="All">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      UTME {yr}
                    </option>
                  ))}
                  <option value="Unspecified">Unspecified Year</option>
                </select>
              </div>
            </div>

            {/* Question Actions */}
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
              {/* Export to CSV Button */}
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={questions.length === 0}
                className="px-3.5 py-2 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40"
              >
                <span>📥</span>
                <span>Export to CSV</span>
              </button>

              {/* Bulk CSV Upload Button */}
              {canManageQuestions && (
                <button
                  type="button"
                  onClick={() => {
                    setBulkError(null)
                    setShowBulkUploadModal(true)
                  }}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>📂</span>
                  <span>Bulk CSV Upload</span>
                </button>
              )}

              {/* Add Single Question Button */}
              {canManageQuestions && (
                <button
                  type="button"
                  onClick={handleOpenAddQuestionModal}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>＋</span>
                  <span>Add Question</span>
                </button>
              )}

              {/* Bulk Wipe Button (Super Admin Only) */}
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setWipeConfirmationInput('')
                    setShowBulkWipeModal(true)
                  }}
                  disabled={questions.length === 0}
                  className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-40"
                >
                  <span>🗑️</span>
                  <span>Wipe Subject Bank</span>
                </button>
              )}
            </div>
          </div>

          {/* Search bar inside Question Bank */}
          <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-2xs flex items-center justify-between gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Search questions by text or explanation keywords..."
                value={questionSearch}
                onChange={(e) => {
                  setQuestionSearch(e.target.value)
                  setCurrentPage(1)
                }}
                className="w-full px-3.5 py-1.5 text-xs sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {questionSearch && (
                <button
                  onClick={() => setQuestionSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="text-xs text-gray-500 whitespace-nowrap">
              Showing <strong className="text-gray-900">{filteredQuestions.length}</strong> of{' '}
              <strong className="text-gray-900">{questions.length}</strong> questions
            </div>
          </div>

          {/* Questions List & Pagination */}
          {loadingQuestions ? (
            <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
              <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="mt-3 text-xs text-gray-500">Fetching questions from Supabase questions table...</p>
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
              <span className="text-3xl">📝</span>
              <h3 className="mt-2 text-sm font-bold text-gray-900">No matching questions found</h3>
              <p className="mt-1 text-xs text-gray-500">
                {questions.length === 0
                  ? 'Click "+ Add Question" or "📂 Bulk CSV Upload" to add past questions.'
                  : 'Try clearing your search query or changing the exam year filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {paginatedQuestions.map((q, idx) => {
                const questionNumber = (currentPage - 1) * questionsPerPage + idx + 1
                return (
                  <div key={q.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-2xs space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-xs">
                          {questionNumber}
                        </span>
                        {q.exam_year && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-100 text-gray-600">
                            UTME {q.exam_year}
                          </span>
                        )}
                        <span className="text-[11px] text-gray-400 font-mono">ID: {q.id.slice(0, 8)}...</span>
                      </div>

                      {canManageQuestions && (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleOpenEditQuestionModal(q)}
                            className="text-xs text-emerald-600 hover:text-emerald-700 font-semibold px-2 py-1 rounded hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-colors cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="text-xs text-red-600 hover:text-red-700 font-semibold px-2 py-1 rounded hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>

                    {q.image_url && (
                      <div className="my-2">
                        <img
                          src={q.image_url}
                          alt="Question diagram"
                          className="max-h-48 max-w-full object-contain rounded-md border border-gray-200 bg-white"
                        />
                      </div>
                    )}

                    <p className="text-sm font-medium text-gray-900 leading-relaxed">{q.question_text}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {[
                        { key: 'A', text: q.option_a },
                        { key: 'B', text: q.option_b },
                        { key: 'C', text: q.option_c },
                        { key: 'D', text: q.option_d },
                      ].map((opt) => (
                        <div
                          key={opt.key}
                          className={`p-2.5 rounded-lg border flex items-center gap-2 ${
                            opt.key === q.correct_option
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                              : 'bg-gray-50 border-gray-200 text-gray-700'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                              opt.key === q.correct_option
                                ? 'bg-emerald-600 text-white'
                                : 'bg-gray-200 text-gray-600'
                            }`}
                          >
                            {opt.key}
                          </span>
                          <span>{opt.text}</span>
                          {opt.key === q.correct_option && (
                            <span className="ml-auto text-[10px] uppercase font-bold text-emerald-600">
                              Correct
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {q.explanation && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                        <strong>Explanation:</strong> {q.explanation}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="p-4 bg-white rounded-xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                  <div className="text-gray-500">
                    Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> (
                    {filteredQuestions.length} total questions)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 border border-gray-300 rounded-lg font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      ← Previous
                    </button>
                    <span className="font-mono text-gray-700 font-bold px-2">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1.5 border border-gray-300 rounded-lg font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Next →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 3: SUPPORT INBOX & CANDIDATE INQUIRIES (Admin & Super Admin)    */}
      {/* ======================================================================= */}
      {activeTab === 'support' && (
        <div className="space-y-6">
          {/* Header & Filter Controls Bar */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 flex items-center gap-2">
                  <span>📬</span>
                  <span>Candidate Support Inbox & Inquiries</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Direct communication channels with candidates. Review inquiries, syllabus disputes, and technical support requests.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={fetchSupportTickets}
                  disabled={loadingSupportTickets}
                  className="px-3.5 py-2 border border-gray-300 rounded-xl text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className={loadingSupportTickets ? 'animate-spin' : ''}>↻</span>
                  <span>Refresh Inbox</span>
                </button>
              </div>
            </div>

            {/* Filter Controls Row */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-gray-100 items-center">
              {/* Search */}
              <div className="sm:col-span-6">
                <input
                  type="text"
                  value={supportSearch}
                  onChange={(e) => setSupportSearch(e.target.value)}
                  placeholder="Search by candidate name, guest email, subject, or ticket ID..."
                  className="w-full px-3.5 py-2 text-xs sm:text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Status Filter */}
              <div className="sm:col-span-3">
                <select
                  value={supportStatusFilter}
                  onChange={(e) => setSupportStatusFilter(e.target.value as 'all' | 'open' | 'resolved')}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-xl bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                >
                  <option value="open">Status: Open Only ({openTicketsCount})</option>
                  <option value="all">Status: All Tickets ({supportTickets.length})</option>
                  <option value="resolved">Status: Resolved Only</option>
                </select>
              </div>

              {/* Category Filter */}
              <div className="sm:col-span-3">
                <select
                  value={supportCategoryFilter}
                  onChange={(e) => setSupportCategoryFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-xl bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                >
                  <option value="All">All Categories</option>
                  <option value="Technical">Technical</option>
                  <option value="Question Bank Feedback">Question Bank Feedback</option>
                  <option value="Exam Inquiry">Exam Inquiry</option>
                  <option value="Payment">Payment</option>
                  <option value="Candidate Support">Candidate Support</option>
                  <option value="General">General</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
          </div>

          {/* Action Notification Message */}
          {supportActionMsg && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
                supportActionMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <span>{supportActionMsg.type === 'success' ? '✓' : '⚠️'}</span>
                <span>{supportActionMsg.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setSupportActionMsg(null)}
                className="text-gray-500 hover:text-gray-700 font-bold ml-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Main Tickets Interface: Split Pane */}
          {loadingSupportTickets ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 shadow-2xs">
              <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="mt-3 text-xs text-gray-500">Loading support inbox tickets...</p>
            </div>
          ) : filteredSupportTickets.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-dashed border-gray-300 shadow-2xs space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 text-2xl flex items-center justify-center mx-auto border border-emerald-100">
                📫
              </div>
              <h3 className="text-base font-bold text-gray-900">No Support Tickets Match Your Filters</h3>
              <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
                {supportTickets.length === 0
                  ? 'No support inquiries have been submitted yet. Candidate questions submitted via the contact form or dashboard will appear here.'
                  : 'Try clearing your search query or selecting a different status/category filter.'}
              </p>
              {(supportSearch || supportStatusFilter !== 'all' || supportCategoryFilter !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSupportSearch('')
                    setSupportStatusFilter('all')
                    setSupportCategoryFilter('All')
                  }}
                  className="mt-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Master Ticket List (5 cols) */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden flex flex-col">
                <div className="p-3.5 border-b border-gray-100 bg-gray-50/70 flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                    Tickets ({filteredSupportTickets.length})
                  </span>
                  <span className="text-[11px] text-gray-500 font-medium">
                    {openTicketsCount} Active Open
                  </span>
                </div>

                <div className="divide-y divide-gray-100 max-h-[620px] overflow-y-auto">
                  {filteredSupportTickets.map((t) => {
                    const isSelected = selectedAdminTicket?.id === t.id
                    const isOpen = t.status === 'open'
                    const candidateName =
                      t.candidate?.full_name || t.guest_name || 'Anonymous User'

                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectAdminTicket(t)}
                        className={`w-full text-left p-4 transition-colors flex flex-col gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/70 border-l-4 border-emerald-600'
                            : 'hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200 truncate max-w-[140px]">
                            {t.category}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider shrink-0 ${
                              isOpen
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-gray-100 text-gray-600 border-gray-200'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOpen ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
                              }`}
                            ></span>
                            {isOpen ? 'Open' : 'Resolved'}
                          </span>
                        </div>

                        <h4 className="text-xs sm:text-sm font-bold text-gray-900 line-clamp-1">
                          {t.subject}
                        </h4>

                        <div className="flex items-center justify-between text-[11px] text-gray-500 mt-0.5">
                          <span className="font-medium text-gray-700 truncate max-w-[160px]">
                            👤 {candidateName}
                          </span>
                          {t.candidate?.track && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                              {t.candidate.track}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-gray-400 mt-1 pt-1 border-t border-gray-100/60 font-mono">
                          <span>Ref: JMB-{t.id.slice(0, 8).toUpperCase()}</span>
                          <span>{formatTicketDate(t.created_at)}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Right Column: Ticket Detail & Conversation Thread (7 cols) */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden flex flex-col">
                {selectedAdminTicket ? (
                  <>
                    {/* Ticket Header & Status Toggle */}
                    <div className="p-4 sm:p-5 border-b border-gray-100 bg-gray-50/50">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white text-gray-700 border border-gray-200">
                            {selectedAdminTicket.category}
                          </span>
                          <span className="text-[11px] font-mono text-gray-400">
                            Ref: JMB-{selectedAdminTicket.id.slice(0, 8).toUpperCase()}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border uppercase tracking-wider ${
                              selectedAdminTicket.status === 'open'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-gray-100 text-gray-600 border-gray-200'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                selectedAdminTicket.status === 'open'
                                  ? 'bg-emerald-500 animate-pulse'
                                  : 'bg-gray-400'
                              }`}
                            ></span>
                            {selectedAdminTicket.status === 'open' ? 'Open' : 'Resolved'}
                          </span>

                          <button
                            type="button"
                            onClick={handleToggleTicketStatus}
                            disabled={updatingTicketStatus}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer flex items-center gap-1.5 ${
                              selectedAdminTicket.status === 'open'
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : 'bg-slate-700 hover:bg-slate-800 text-white'
                            } disabled:opacity-50`}
                          >
                            {updatingTicketStatus ? (
                              <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            ) : selectedAdminTicket.status === 'open' ? (
                              <span>✓ Mark as Resolved</span>
                            ) : (
                              <span>↺ Reopen Ticket</span>
                            )}
                          </button>

                          {canManageMonetizationInvites && selectedAdminTicket.user_id && (
                            <button
                              type="button"
                              onClick={() => handleTicketReissueMonetization(selectedAdminTicket)}
                              className="px-3 py-1 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-2xs transition-all cursor-pointer flex items-center gap-1.5"
                              title="Re-issue monetization invitation to this candidate and resolve ticket"
                            >
                              <span>⭐</span>
                              <span>Re-issue Monetization Invite</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                        {selectedAdminTicket.subject}
                      </h3>

                      {/* Candidate Meta Box */}
                      <div className="mt-3 p-3 rounded-xl bg-white border border-gray-200 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <div className="text-[10px] uppercase font-bold text-gray-400">Sender / Candidate</div>
                          <div className="font-semibold text-gray-900 truncate">
                            {selectedAdminTicket.candidate?.full_name || selectedAdminTicket.guest_name || 'Guest'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-gray-400">Email Address</div>
                          <div className="font-semibold text-gray-700 truncate">
                            {selectedAdminTicket.guest_email || (selectedAdminTicket.user_id ? 'Authenticated Account' : 'None')}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-gray-400">Track</div>
                          <div className="font-semibold text-gray-900">
                            {selectedAdminTicket.candidate?.track || 'N/A'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-gray-400">Role / Status</div>
                          <div className="font-semibold capitalize text-emerald-700">
                            {selectedAdminTicket.candidate?.role || (selectedAdminTicket.user_id ? 'student' : 'Guest')}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Messages Scroll Area */}
                    <div className="p-4 sm:p-5 space-y-3.5 max-h-[380px] overflow-y-auto bg-slate-50/40">
                      {loadingAdminMessages ? (
                        <div className="py-8 text-center text-xs text-gray-400">
                          Loading conversation messages...
                        </div>
                      ) : adminTicketMessages.length === 0 ? (
                        <div className="py-8 text-center text-xs text-gray-400">
                          No messages recorded on this ticket yet.
                        </div>
                      ) : (
                        adminTicketMessages.map((msg) => {
                          const isStaff =
                            msg.sender_id === currentUser?.id ||
                            (msg.sender_name && (msg.sender_name.includes('🛡️') || msg.sender_name.includes('Admin') || msg.sender_name.includes('Moderator')))

                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${
                                isStaff ? 'items-end' : 'items-start'
                              }`}
                            >
                              <div className="flex items-center gap-2 mb-1 text-[11px] text-gray-400">
                                <span className={`font-semibold ${isStaff ? 'text-emerald-700' : 'text-gray-700'}`}>
                                  {isStaff
                                    ? msg.sender_name || '🛡️ Staff Member'
                                    : msg.sender_name || selectedAdminTicket.candidate?.full_name || selectedAdminTicket.guest_name || 'Candidate'}
                                </span>
                                <span>•</span>
                                <span>{formatTicketDate(msg.created_at)}</span>
                              </div>
                              <div
                                className={`p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed max-w-[85%] sm:max-w-[78%] whitespace-pre-wrap ${
                                  isStaff
                                    ? 'bg-emerald-600 text-white rounded-br-xs shadow-xs'
                                    : 'bg-white text-gray-900 border border-gray-200 rounded-bl-xs shadow-2xs'
                                }`}
                              >
                                {msg.message}
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>

                    {/* Admin Reply Composer */}
                    <div className="p-4 border-t border-gray-100 bg-white space-y-2">
                      <label htmlFor="admin-reply-input" className="sr-only">
                        Post staff response or academic explanation
                      </label>
                      <textarea
                        id="admin-reply-input"
                        rows={3}
                        value={adminReplyText}
                        onChange={(e) => setAdminReplyText(e.target.value)}
                        placeholder="Type official staff response or resolution notes to candidate..."
                        className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 resize-none"
                      />
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-[11px] text-gray-400">
                          Responses are delivered directly to the candidate's dashboard.
                        </span>
                        <button
                          type="button"
                          onClick={handleSendAdminReply}
                          disabled={sendingAdminReply || !adminReplyText.trim()}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          {sendingAdminReply ? (
                            <>
                              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                              <span>Sending Reply...</span>
                            </>
                          ) : (
                            <>
                              <span>Send Official Reply</span>
                              <span>→</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="p-12 text-center text-gray-400 space-y-2">
                    <span className="text-3xl">👈</span>
                    <p className="text-xs">Select a support ticket from the list on the left to inspect the conversation and send replies.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION: NOTICE BOARD MANAGER (Admin & Super Admin)                    */}
      {/* ======================================================================= */}
      {activeTab === 'notices' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                <span>📢</span>
                <span>Global Notice Board</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Broadcast announcements, system maintenance notes, and JAMB updates to candidate dashboards.
              </p>
            </div>
            {canPostNotices ? (
              <button
                type="button"
                onClick={handleOpenCreateNotice}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer transition-colors"
              >
                <span>+</span>
                <span>Post Announcement</span>
              </button>
            ) : (
              <span className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-gray-100 text-gray-500 border border-gray-200">
                🔒 Posting Restricted
              </span>
            )}
          </div>

          {noticeSuccessMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold animate-in fade-in">
              {noticeSuccessMsg}
            </div>
          )}

          {loadingNotices ? (
            <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
              <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
              <p className="mt-3 text-xs text-gray-500">Loading notices...</p>
            </div>
          ) : notices.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-xl border border-gray-200 space-y-3">
              <span className="text-4xl">📢</span>
              <h3 className="text-sm font-bold text-gray-900">No Announcements Posted Yet</h3>
              <p className="text-xs text-gray-500 max-w-sm mx-auto">
                Keep candidates informed by publishing examination dates, syllabus changes, or platform improvements.
              </p>
              {canPostNotices && (
                <button
                  type="button"
                  onClick={handleOpenCreateNotice}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
                >
                  <span>+</span>
                  <span>Post First Announcement</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {notices.map((notice) => (
                <div
                  key={notice.id}
                  className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs flex flex-col justify-between gap-4 hover:shadow-xs transition-shadow"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <span>📢</span>
                        <span>Announcement</span>
                      </span>
                      <span className="text-[11px] font-mono text-gray-400">
                        {new Date(notice.created_at).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-gray-900 leading-snug">
                      {notice.title}
                    </h3>
                    <p className="text-xs text-gray-600 whitespace-pre-line leading-relaxed">
                      {notice.content}
                    </p>
                  </div>

                  {canPostNotices && (
                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
                      <button
                        type="button"
                        onClick={() => handleOpenEditNotice(notice)}
                        className="px-3 py-1 rounded-lg text-xs font-semibold text-gray-700 hover:text-emerald-700 hover:bg-gray-100 border border-gray-200 transition-colors cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setNoticeToDelete(notice)}
                        className="px-3 py-1 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 3B: NOTIFICATION AUTOMATION & TEMPLATES                         */}
      {/* ======================================================================= */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          {isSuperAdmin && (
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-indigo-200 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Super Admin Only
                  </div>
                  <h2 className="text-lg font-bold text-gray-900 mt-1 flex items-center gap-2">
                    <span>📧</span>
                    <span>Automated Admin Email Alerts (Free Tier)</span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Receive real-time audit emails via Resend or Brevo when critical sign-ups, Pro upgrades, partner requests, withdrawals, support inquiries, or security events occur.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2.5 cursor-pointer self-start sm:self-center">
                  <span className="text-xs font-bold text-gray-700">
                    {emailAlertsEnabled ? 'Alerts ON' : 'Alerts OFF'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEmailAlertsEnabled((prev) => !prev)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                      emailAlertsEnabled ? 'bg-emerald-600' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        emailAlertsEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </label>
              </div>

              {emailAlertMsg && (
                <div
                  className={`p-3.5 rounded-xl text-xs sm:text-sm flex items-center justify-between border ${
                    emailAlertMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  <span>{emailAlertMsg.text}</span>
                  <button
                    type="button"
                    onClick={() => setEmailAlertMsg(null)}
                    className="text-gray-400 hover:text-gray-600 text-sm font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-bold text-gray-700">
                  Alert Recipient Email
                </label>
                <input
                  type="email"
                  value={emailAlertRecipient}
                  onChange={(e) => setEmailAlertRecipient(e.target.value)}
                  placeholder={currentUser?.email || 'admin@jambstar.tech'}
                  className="w-full max-w-lg px-3.5 py-2.5 border border-gray-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  Tip: Before verifying <span className="font-mono">jambstar.tech</span> in Resend, enter your Resend account email. Once you verify <span className="font-mono">jambstar.tech</span> in Resend and set <span className="font-mono">ALERT_FROM_EMAIL=JAMBStar Alerts &lt;alerts@jambstar.tech&gt;</span>, you can route alerts to <span className="font-mono">support@jambstar.tech</span> or any inbox.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { label: 'New User Sign-Ups', checked: emailAlertNewSignup, setter: setEmailAlertNewSignup },
                  { label: 'Pro Package Upgrades', checked: emailAlertProUpgrade, setter: setEmailAlertProUpgrade },
                  { label: 'Partner & Bulk Coaching Batches', checked: emailAlertPartnerRequest, setter: setEmailAlertPartnerRequest },
                  { label: 'Withdrawal Requests', checked: emailAlertWithdrawal, setter: setEmailAlertWithdrawal },
                  { label: 'Contact Page Support Inquiries', checked: emailAlertSupportInquiry, setter: setEmailAlertSupportInquiry },
                  { label: 'Security & Audit Events', checked: emailAlertSecurity, setter: setEmailAlertSecurity },
                ].map((item) => (
                  <label
                    key={item.label}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-gray-200 bg-slate-50/70 cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-gray-800">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => item.setter(e.target.checked)}
                      className="h-4 w-4 accent-emerald-600 rounded cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSaveEmailAlertSettings}
                  disabled={savingEmailAlerts || loadingEmailAlerts}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {savingEmailAlerts ? 'Saving...' : 'Save Email Alert Settings'}
                </button>
                <button
                  type="button"
                  onClick={handleSendTestEmailAlert}
                  disabled={sendingTestEmail}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {sendingTestEmail ? 'Sending Test...' : 'Send Test Email'}
                </button>
                <button
                  type="button"
                  onClick={fetchEmailAlertSettingsAndLogs}
                  disabled={loadingEmailAlerts}
                  className="px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  {loadingEmailAlerts ? 'Refreshing...' : '↻ Refresh Logs'}
                </button>
              </div>

              <div className="pt-3 border-t border-gray-100 space-y-2">
                <div className="text-xs font-bold text-gray-700">Recent Email Delivery Logs</div>
                {adminEmailLogs.length === 0 ? (
                  <p className="text-xs text-gray-500">No email alerts logged yet.</p>
                ) : (
                  <div className="w-full overflow-x-auto rounded-xl border border-gray-200">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Time</th>
                          <th className="py-2.5 px-3">Category</th>
                          <th className="py-2.5 px-3">Subject</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Details / Tip</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {adminEmailLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-gray-50/70">
                            <td className="py-2.5 px-3 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                              {new Date(log.created_at).toLocaleString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-gray-700 whitespace-nowrap">
                              {log.event_category}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-gray-900 max-w-[220px] truncate">
                              {log.subject}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  log.status === 'sent'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : log.status === 'skipped'
                                    ? 'bg-amber-100 text-amber-800'
                                    : log.status === 'failed'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {log.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-[11px] text-gray-500 max-w-[240px] truncate" title={log.error_message || ''}>
                              {log.error_message || (log.provider ? `via ${log.provider}` : 'Queued')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {!canManageNotifications ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 shadow-sm space-y-3">
              <span className="text-4xl">🔒</span>
              <h2 className="text-xl font-extrabold text-gray-900">
                Notification Templates Access Disabled
              </h2>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                Super Admin has disabled your permission to edit automated user notification templates. Please contact a Super Admin if you need this access restored.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <span>🔔</span>
                    <span>Notification Automation &amp; Templates</span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Customize automated user notification wording or turn individual event triggers on or off.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchNotificationTemplates}
                  disabled={loadingTemplates}
                  className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer self-start sm:self-auto"
                >
                  {loadingTemplates ? 'Refreshing...' : '↻ Refresh Templates'}
                </button>
              </div>

              {templateMsg && (
                <div
                  className={`p-4 rounded-xl text-xs sm:text-sm flex items-center justify-between border ${
                    templateMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  <span>{templateMsg.text}</span>
                  <button
                    type="button"
                    onClick={() => setTemplateMsg(null)}
                    className="text-gray-400 hover:text-gray-600 text-sm font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {loadingTemplates ? (
                <div className="bg-white p-12 text-center rounded-2xl border border-gray-200">
                  <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="mt-3 text-xs text-gray-500">Loading notification templates...</p>
                </div>
              ) : (
                (['welcome', 'partnership', 'monetization', 'payout', 'account', 'admin'] as const).map((cat) => {
                  const items = notificationTemplates.filter((t) => t.category === cat)
                  if (items.length === 0) return null
                  return (
                    <div key={cat} className="space-y-3">
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 px-1">
                        {cat} Notifications ({items.length})
                      </h3>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {items.map((tpl) => {
                          const draft = templateDrafts[tpl.event_key] || {
                            title: tpl.title_template,
                            message: tpl.message_template,
                            is_enabled: tpl.is_enabled,
                          }
                          const isSaving = savingTemplateKey === tpl.event_key
                          return (
                            <div
                              key={tpl.event_key}
                              className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-3"
                            >
                              <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
                                <div>
                                  <div className="text-sm font-bold text-gray-900">{tpl.label}</div>
                                  <p className="text-[11px] text-gray-500 mt-0.5">{tpl.description}</p>
                                  <span className="inline-block mt-1 text-[10px] font-mono text-slate-400">
                                    Key: {tpl.event_key}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTemplateDrafts((prev) => ({
                                      ...prev,
                                      [tpl.event_key]: { ...draft, is_enabled: !draft.is_enabled },
                                    }))
                                  }
                                  className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                    draft.is_enabled
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                      : 'bg-gray-100 text-gray-600 border border-gray-300'
                                  }`}
                                >
                                  {draft.is_enabled ? 'Enabled' : 'Disabled'}
                                </button>
                              </div>

                              <div className="space-y-2">
                                <label className="block text-[11px] font-bold text-gray-700">
                                  Notification Title
                                </label>
                                <input
                                  type="text"
                                  value={draft.title}
                                  onChange={(e) =>
                                    setTemplateDrafts((prev) => ({
                                      ...prev,
                                      [tpl.event_key]: { ...draft, title: e.target.value },
                                    }))
                                  }
                                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>

                              <div className="space-y-2">
                                <label className="block text-[11px] font-bold text-gray-700">
                                  Notification Message
                                </label>
                                <textarea
                                  rows={3}
                                  value={draft.message}
                                  onChange={(e) =>
                                    setTemplateDrafts((prev) => ({
                                      ...prev,
                                      [tpl.event_key]: { ...draft, message: e.target.value },
                                    }))
                                  }
                                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>

                              {tpl.available_placeholders && tpl.available_placeholders.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-semibold text-gray-400">
                                    Insert placeholder:
                                  </span>
                                  {tpl.available_placeholders.map((ph) => (
                                    <button
                                      key={ph}
                                      type="button"
                                      onClick={() =>
                                        setTemplateDrafts((prev) => ({
                                          ...prev,
                                          [tpl.event_key]: {
                                            ...draft,
                                            message: draft.message ? `${draft.message} ${ph}` : ph,
                                          },
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-mono cursor-pointer"
                                    >
                                      {ph}
                                    </button>
                                  ))}
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-100">
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleResetNotificationTemplate(tpl.event_key)}
                                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-[11px] font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                                >
                                  Reset to Default
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => handleSaveNotificationTemplate(tpl.event_key)}
                                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs cursor-pointer disabled:opacity-50"
                                >
                                  {isSaving ? 'Saving...' : 'Save Template'}
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 4: USER & ROLE MANAGEMENT (Admin & Super Admin)                 */}
      {/* ======================================================================= */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {!canManageUsers ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 shadow-sm space-y-3">
              <span className="text-4xl">🔒</span>
              <h2 className="text-xl font-extrabold text-gray-900">
                User Management Access Restricted
              </h2>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                You do not have administrative permission to manage student accounts. Contact the Super Admin to request access.
              </p>
            </div>
          ) : (
            <>
          {profileActionMsg && (
            <div
              className={`p-4 rounded-xl text-xs sm:text-sm flex items-center justify-between border ${
                profileActionMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-red-50 text-red-800 border-red-200'
              }`}
            >
              <span>{profileActionMsg.text}</span>
              <button
                onClick={() => setProfileActionMsg(null)}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>
          )}

          {/* Quick Admin Grant Box (Super Admin Only) */}
          {isSuperAdmin && (
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 p-4 rounded-2xl border border-emerald-200 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  <h3 className="text-xs sm:text-sm font-bold text-emerald-950">
                    Assign Admin by User Name or ID
                  </h3>
                </div>
                <p className="text-xs text-emerald-800">
                  Quickly locate any student candidate and instantly elevate them to Admin privileges.
                </p>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Type student name or ID to search..."
                    value={quickGrantSearch}
                    onChange={(e) => setQuickGrantSearch(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  {quickGrantCandidates.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg p-2 space-y-1.5 max-h-56 overflow-y-auto">
                      {quickGrantCandidates.map((c) => (
                        <div
                          key={c.id}
                          className="p-2 rounded-lg bg-gray-50 hover:bg-emerald-50 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-bold text-gray-900">{c.full_name || 'Unnamed Student'}</div>
                            <div className="text-[10px] font-mono text-gray-400">ID: {c.id}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateRole(c.id, 'admin')
                              setQuickGrantSearch('')
                            }}
                            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs cursor-pointer shadow-xs"
                          >
                            Grant Admin
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Quick Manual Pro Tier Grant/Revoke Box (Super Admin & Authorized Staff) */}
            {canManagePro && (
              <div className="bg-gradient-to-r from-amber-50 to-orange-50 p-4 rounded-2xl border border-amber-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">⭐</span>
                    <h3 className="text-xs sm:text-sm font-bold text-amber-950">
                      Manual JAMBStar Pro Tier Management
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded border border-amber-300">
                    {isSuperAdmin ? 'Super Admin Override' : 'Authorized Staff'}
                  </span>
                </div>
                <p className="text-xs text-amber-800">
                  Search any user account by email, user ID, or name to manually activate or revoke full Pro tier access, bypassing Paystack checkout.
                </p>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Type candidate email, user ID, or name to grant or revoke Pro..."
                    value={proGrantSearch}
                    onChange={(e) => setProGrantSearch(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  {proGrantCandidates.length > 0 ? (
                    <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg p-2 space-y-1.5 max-h-60 overflow-y-auto">
                      {proGrantCandidates.map((c) => {
                        const isPro = c.tier === 'pro'
                        return (
                          <div
                            key={c.id}
                            className="p-2.5 rounded-lg bg-gray-50 hover:bg-amber-50/60 flex items-center justify-between gap-3 text-xs border border-gray-100"
                          >
                            <div>
                              <div className="font-bold text-gray-900 flex items-center gap-2">
                                <span>{c.full_name || 'Unnamed Candidate'}</span>
                                {isPro ? (
                                  <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.5 rounded border border-amber-300">
                                    ⭐ Pro Active
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-gray-100 text-gray-600 font-medium px-1.5 py-0.5 rounded">
                                    Free Tier
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-gray-400">ID: {c.id}</div>
                            </div>
                            <div>
                              {isPro ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleToggleUserTier(c.id, 'free')
                                    setProGrantSearch('')
                                  }}
                                  className="px-3 py-1 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg text-xs cursor-pointer border border-red-200 transition-colors"
                                >
                                  Revoke Pro
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleToggleUserTier(c.id, 'pro')
                                    setProGrantSearch('')
                                  }}
                                  className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg text-xs cursor-pointer shadow-xs transition-colors"
                                >
                                  ⭐ Grant Pro
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : proGrantSearch.trim().length >= 4 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg p-3 space-y-2 text-xs">
                      <div className="text-gray-600 flex items-center gap-1.5">
                        <span>ℹ️</span>
                        <span>No candidate in preloaded list matching <strong className="font-mono text-gray-900">"{proGrantSearch}"</strong>. Apply tier update directly to this User ID:</span>
                      </div>
                      <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => {
                            handleToggleUserTier(proGrantSearch.trim(), 'pro')
                            setProGrantSearch('')
                          }}
                          className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg text-xs cursor-pointer shadow-xs"
                        >
                          ⭐ Grant Pro to this ID
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleToggleUserTier(proGrantSearch.trim(), 'free')
                            setProGrantSearch('')
                          }}
                          className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 font-bold rounded-lg text-xs cursor-pointer border border-red-200"
                        >
                          Revoke Pro for this ID
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Search & Filters */}
              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row gap-3 items-center justify-between">
                <div className="w-full sm:w-72">
                  <input
                    type="text"
                    placeholder="Search candidate by name or ID..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-gray-500">Track:</span>
                    <select
                      value={trackFilter}
                      onChange={(e) => setTrackFilter(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="All">All Tracks</option>
                      <option value="Science">Science</option>
                      <option value="Arts">Arts</option>
                      <option value="Commercial">Commercial</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-gray-500">Role:</span>
                    <select
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="All">All Roles</option>
                      <option value="student">Student</option>
                      <option value="admin">Admin</option>
                      <option value="super_admin">Super Admin</option>
                    </select>
                  </div>

                  <button
                    onClick={fetchProfiles}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    ↻ Refresh
                  </button>

                  {canManageMonetizationInvites && (
                    <button
                      type="button"
                      onClick={handleInviteAllProUsers}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                      title="Bulk send affiliate monetization invitations to all uninvited Pro candidates"
                    >
                      <span>⭐</span>
                      <span>Invite All Uninvited Pro Users</span>
                    </button>
                  )}
                </div>
              </div>

              {/* User Table (Desktop) & Cards (Mobile) */}
              {loadingProfiles ? (
                <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
                  <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="mt-3 text-xs text-gray-500">Loading candidate profiles from Supabase...</p>
                </div>
              ) : filteredProfiles.length === 0 ? (
                <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
                  <span className="text-3xl">🔍</span>
                  <h3 className="mt-2 text-sm font-bold text-gray-900">No candidates match the filter</h3>
                  <p className="mt-1 text-xs text-gray-500">Try clearing your search query or selecting a different track.</p>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-gray-200 shadow-2xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-3 px-4">Candidate Profile</th>
                          <th className="py-3 px-4">Track</th>
                          <th className="py-3 px-4">Tier</th>
                          <th className="py-3 px-4">Monetization</th>
                          <th className="py-3 px-4">Current Role</th>
                          <th className="py-3 px-4">Role Switcher</th>
                          <th className="py-3 px-4 text-right">Account Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredProfiles.map((p) => {
                          const isSelf = p.id === currentUser?.id
                          return (
                            <tr key={p.id} className="hover:bg-gray-50/70 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center text-xs">
                                    {(p.full_name || 'U').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="font-semibold text-gray-900 flex items-center gap-1.5">
                                      <span>{p.full_name || 'Unnamed Candidate'}</span>
                                      {isSelf && (
                                        <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-1.5 py-0.2 rounded">
                                          You
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] font-mono text-gray-400 truncate max-w-[180px] sm:max-w-none">
                                      ID: {p.id}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                    p.track === 'Science'
                                      ? 'bg-blue-100 text-blue-700'
                                      : p.track === 'Arts'
                                      ? 'bg-purple-100 text-purple-700'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {p.track}
                                </span>
                              </td>

                              {/* Candidate Tier */}
                              <td className="py-3.5 px-4">
                                {p.tier === 'pro' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                    <span>⭐</span>
                                    <span>Pro</span>
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
                                    Free
                                  </span>
                                )}
                              </td>

                              {/* Monetization Status */}
                              <td className="py-3.5 px-4">
                                {p.monetization_status === 'active' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                                    <span>✓</span>
                                    <span>Active</span>
                                  </span>
                                ) : p.monetization_status === 'invited' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                                    <span>⏳</span>
                                    <span>Invited</span>
                                  </span>
                                ) : p.monetization_status === 'declined' ? (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                                    Declined
                                  </span>
                                ) : (
                                  <span className="text-xs text-gray-400">None</span>
                                )}
                              </td>

                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${
                                    p.role === 'super_admin'
                                      ? 'bg-indigo-100 text-indigo-700'
                                      : p.role === 'admin'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-gray-100 text-gray-700'
                                  }`}
                                >
                                  {p.role}
                                </span>
                              </td>

                              {/* Role Switcher */}
                              <td className="py-3.5 px-4">
                                {isSelf ? (
                                  <span className="text-xs text-gray-400 italic font-mono">
                                    Super Admin (Locked)
                                  </span>
                                ) : isSuperAdmin ? (
                                  <select
                                    value={p.role}
                                    onChange={(e) =>
                                      handleUpdateRole(
                                        p.id,
                                        e.target.value as 'student' | 'admin' | 'super_admin'
                                      )
                                    }
                                    className="px-2.5 py-1 text-xs border border-gray-300 rounded-lg bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                                  >
                                    <option value="student">Student</option>
                                    <option value="admin">Admin</option>
                                    {p.role === 'super_admin' && (
                                      <option value="super_admin">Super Admin</option>
                                    )}
                                  </select>
                                ) : (
                                  <span className="text-xs text-gray-500 font-medium capitalize">
                                    {p.role}
                                  </span>
                                )}
                              </td>

                              {/* Account Actions: Pro Grant/Revoke, Direct Message & Delete Account */}
                              <td className="py-3.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  {/* Manual Pro Access Grant / Revoke */}
                                  {canManagePro && !isSelf && (
                                    p.tier === 'pro' ? (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleUserTier(p.id, 'free')}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
                                        title="Revoke Pro Access"
                                      >
                                        <span>Revoke Pro</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleUserTier(p.id, 'pro')}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors cursor-pointer"
                                        title="Grant Pro Access (Bypass Payment)"
                                      >
                                        <span>⭐ Grant Pro</span>
                                      </button>
                                    )
                                  )}

                                  {/* Monetization Invite Action */}
                                  {canManageMonetizationInvites && !isSelf && (p.tier === 'pro' || p.is_pro === true) && p.monetization_status !== 'active' && (
                                    <button
                                      type="button"
                                      onClick={() => handleReissueMonetizationInvite(p.id, p.full_name)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg transition-colors cursor-pointer"
                                      title="Send / Re-issue Monetization Invite"
                                    >
                                      <span>⭐</span>
                                      <span>{p.monetization_status === 'declined' || p.monetization_status === 'invited' ? 'Re-invite' : 'Invite'}</span>
                                    </button>
                                  )}

                                  {!isSelf && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenDirectMessage(p)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                                      title="Send Direct Message to Candidate"
                                    >
                                      <span>💬</span>
                                      <span>Message</span>
                                    </button>
                                  )}
                                  {isSelf ? (
                                    <span className="text-xs text-gray-400 italic">Self Account</span>
                                  ) : isSuperAdmin ? (
                                    <button
                                      onClick={() => setUserToDelete(p)}
                                      className="px-2.5 py-1 text-xs font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition-colors cursor-pointer"
                                    >
                                      Delete Account
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 5: ADMIN ACCESS & PLAIN-ENGLISH RBAC MATRIX                     */}
      {/* ======================================================================= */}
      {activeTab === 'access' && (
        <div className="space-y-6">
          {/* Visible to ALL Admins: My Access & Permissions Card */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <span>🔑</span>
                  <span>My Access &amp; Permissions</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Plain-English overview of the specialized administrative capabilities currently active on your account.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-purple-100 text-purple-800 border border-purple-200 self-start sm:self-center">
                {isSuperAdmin ? 'Super Admin (Full Access)' : 'Standard Admin'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {ADMIN_PERMISSIONS_CATALOG.map((perm) => {
                const isGranted =
                  isSuperAdmin ||
                  (perm.key === 'can_manage_notifications'
                    ? currentUser?.can_manage_notifications !== false
                    : currentUser?.[perm.key] === true)
                return (
                  <div
                    key={perm.key}
                    className={`p-4 rounded-xl border transition-all space-y-2 ${
                      isGranted
                        ? 'bg-emerald-50/60 border-emerald-300 text-emerald-950'
                        : 'bg-gray-50 border-gray-200 text-gray-400 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base">{perm.icon}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          isGranted
                            ? 'bg-emerald-600 text-white'
                            : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {isGranted ? '✓ Active' : '🔒 Not Granted'}
                      </span>
                    </div>
                    <h3 className={`text-xs font-bold ${isGranted ? 'text-gray-900' : 'text-gray-600'}`}>
                      {perm.title}
                    </h3>
                    <p className={`text-[11px] leading-relaxed ${isGranted ? 'text-gray-700' : 'text-gray-500'}`}>
                      {perm.description}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>

          {isSuperAdmin && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <span>🛡️</span>
                    <span>Super Admin Team Permissions Control</span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Toggle granular permissions for administrative staff. New admins have sensitive partner and payout permissions OFF by default.
                  </p>
                </div>
                <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200 self-start sm:self-auto">
                  {profiles.filter((p) => p.role === 'admin').length} Active Admin(s)
                </span>
              </div>

              {/* Plain-English Layman Reference Guide */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Plain-English Permission Guide
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px] text-slate-700">
                  {ADMIN_PERMISSIONS_CATALOG.map((perm) => (
                    <div key={perm.key} className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="font-bold text-slate-900">{perm.icon} {perm.title}:</span>{' '}
                      <span>{perm.description}</span>
                    </div>
                  ))}
                </div>
              </div>

              {profileActionMsg && (
                <div
                  className={`p-4 rounded-xl text-xs sm:text-sm flex items-center justify-between border ${
                    profileActionMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-800 border-red-200'
                  }`}
                >
                  <span>{profileActionMsg.text}</span>
                  <button
                    onClick={() => setProfileActionMsg(null)}
                    className="text-gray-400 hover:text-gray-600 text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>
              )}

              {profiles.filter((p) => p.role === 'admin').length === 0 ? (
                <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 space-y-3">
                  <span className="text-4xl">👥</span>
                  <h3 className="text-base font-bold text-gray-900">No Standard Admins Found</h3>
                  <p className="text-xs text-gray-500 max-w-md mx-auto">
                    Users elevated to 'admin' in the User Management tab will appear here for permission controls.
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[800px] text-left text-xs sm:text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-3.5 px-4">Admin Profile</th>
                          <th className="py-3.5 px-4 text-center">Post Notices</th>
                          <th className="py-3.5 px-4 text-center">Manage Users</th>
                          <th className="py-3.5 px-4 text-center">Manage Questions</th>
                          <th className="py-3.5 px-4 text-center">Manage Pro Tier</th>
                          <th className="py-3.5 px-4 text-center">View Monetization</th>
                          <th className="py-3.5 px-4 text-center">Manage Invites</th>
                          <th className="py-3.5 px-4 text-center">Manage Maintenance</th>
                          <th className="py-3.5 px-4 text-center">Process Payouts</th>
                          <th className="py-3.5 px-4 text-center">Manage Partners</th>
                          <th className="py-3.5 px-4 text-center">Manage Notifications</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {profiles
                          .filter((p) => p.role === 'admin')
                          .map((adm) => {
                            const canPost = adm.can_post_notices !== false
                            const canUsers = adm.can_manage_users !== false
                            const canQuestions = adm.can_manage_questions !== false
                            const canPro = adm.can_manage_pro === true
                            const canViewMonet = adm.can_view_monetization === true
                            const canManageInvites = adm.can_manage_monetization_invites === true
                            const canMaintenance = adm.can_manage_maintenance === true
                            const canPayouts = adm.can_process_payouts === true
                            const canPartners = adm.can_manage_partners === true
                            const canNotifs = adm.can_manage_notifications !== false

                            return (
                              <tr key={adm.id} className="hover:bg-gray-50/70 transition-colors">
                                <td className="py-4 px-4">
                                  <div className="flex items-center gap-3">
                                    <div className="w-9 h-9 rounded-full bg-purple-100 text-purple-700 font-bold flex items-center justify-center text-xs">
                                      {(adm.full_name || 'A').charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                      <div className="font-semibold text-gray-900">
                                        {adm.full_name || 'Admin User'}
                                      </div>
                                      <div className="text-[11px] font-mono text-gray-400">
                                        ID: {adm.id}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                {/* Toggle: Post Notices */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(adm.id, 'can_post_notices', canPost)
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                                      canPost ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canPost ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5">
                                    {canPost ? 'Allowed' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Manage Users */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(adm.id, 'can_manage_users', canUsers)
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                                      canUsers ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canUsers ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5">
                                    {canUsers ? 'Allowed' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Manage Questions */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_manage_questions',
                                        canQuestions
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                                      canQuestions ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canQuestions ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5">
                                    {canQuestions ? 'Allowed' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Manage Pro Tier */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_manage_pro',
                                        canPro
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 ${
                                      canPro ? 'bg-amber-500' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canPro ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5 font-medium">
                                    {canPro ? '⭐ Authorized' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: View Monetization */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_view_monetization',
                                        canViewMonet
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                                      canViewMonet ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canViewMonet ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5">
                                    {canViewMonet ? 'Allowed' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Manage Monetization Invites */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_manage_monetization_invites',
                                        canManageInvites
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 ${
                                      canManageInvites ? 'bg-purple-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canManageInvites ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5">
                                    {canManageInvites ? 'Allowed' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Manage System Maintenance */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_manage_maintenance',
                                        canMaintenance
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 ${
                                      canMaintenance ? 'bg-amber-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canMaintenance ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5">
                                    {canMaintenance ? 'Allowed' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Can Process Payouts */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_process_payouts',
                                        canPayouts
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                                      canPayouts ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canPayouts ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5 font-medium">
                                    {canPayouts ? '⚡ Authorized' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Can Manage Partners */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_manage_partners',
                                        canPartners
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
                                      canPartners ? 'bg-indigo-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canPartners ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5 font-medium">
                                    {canPartners ? '🏫 Authorized' : 'Restricted'}
                                  </span>
                                </td>

                                {/* Toggle: Can Manage Notifications */}
                                <td className="py-4 px-4 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAdminPermission(
                                        adm.id,
                                        'can_manage_notifications',
                                        canNotifs
                                      )
                                    }
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                                      canNotifs ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        canNotifs ? 'translate-x-6' : 'translate-x-1'
                                      }`}
                                    />
                                  </button>
                                  <span className="block text-[10px] text-gray-500 mt-0.5 font-medium">
                                    {canNotifs ? '🔔 Authorized' : 'Restricted'}
                                  </span>
                                </td>
                              </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 4: SYSTEM SETTINGS & MAINTENANCE (Super Admin & Auth Staff)       */}
      {/* ======================================================================= */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          {!isSuperAdmin && !canManageMaintenance ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 shadow-sm space-y-3">
              <span className="text-4xl">🔒</span>
              <h2 className="text-xl font-extrabold text-gray-900">
                Administrative Settings Restricted
              </h2>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                Global examination duration, passing marks, and scheduled maintenance controls require Super Admin access or dedicated permission delegation.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* CARD 1: SYSTEM MAINTENANCE & CANDIDATE ACCESS CONTROLS */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-slate-100 text-slate-800 mb-2">
                      <span>🛠️</span>
                      <span>System Maintenance</span>
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">
                      Scheduled Maintenance & Lockout
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Temporarily pause candidate CBT practice for system updates or database maintenance.
                    </p>
                  </div>

                  <div className="shrink-0">
                    {maintenanceSettings.is_maintenance ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black uppercase tracking-wider bg-red-100 text-red-800 border border-red-300 shadow-2xs">
                        <span className="w-2 h-2 rounded-full bg-red-600 animate-ping"></span>
                        <span>🔴 Active</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                        <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                        <span>🟢 Online</span>
                      </span>
                    )}
                  </div>
                </div>

                {maintenanceActionMsg && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between shadow-2xs animate-in fade-in ${
                      maintenanceActionMsg.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span>{maintenanceActionMsg.type === 'success' ? '✓' : '⚠️'}</span>
                      <span>{maintenanceActionMsg.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMaintenanceActionMsg(null)}
                      className="text-gray-400 hover:text-gray-600 font-bold ml-2"
                    >
                      ✕
                    </button>
                  </div>
                )}

                <form onSubmit={handleSaveMaintenance} className="space-y-5 text-xs sm:text-sm">
                  {/* Maintenance Toggle */}
                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <span className="font-bold text-slate-900 block text-xs sm:text-sm">
                        Maintenance Mode
                      </span>
                      <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
                        When enabled, candidate practice routes (/dashboard, /quiz) are redirected to the Maintenance Screen. Administrators retain full access.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canManageMaintenance || savingMaintenance}
                      onClick={() =>
                        setMaintenanceSettings((prev) => ({
                          ...prev,
                          is_maintenance: !prev.is_maintenance,
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 ${
                        maintenanceSettings.is_maintenance ? 'bg-amber-600' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          maintenanceSettings.is_maintenance ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Custom Message */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                      Candidate Maintenance Notice
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={maintenanceSettings.maintenance_message}
                      onChange={(e) =>
                        setMaintenanceSettings({
                          ...maintenanceSettings,
                          maintenance_message: e.target.value,
                        })
                      }
                      placeholder="e.g. We are currently performing scheduled server upgrades. Please check back shortly."
                      className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                    />
                    <p className="text-[11px] text-gray-400 mt-1">
                      Rendered on the candidate Maintenance Screen during downtime.
                    </p>
                  </div>

                  {/* 1. Scheduled Start Time (Auto-ON) */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="block text-xs font-bold text-gray-800 uppercase tracking-wider">
                          1. Scheduled Start Time (Auto-ON)
                        </label>
                        <p className="text-[11px] text-gray-500">
                          Automatically switches system to maintenance mode at this time.
                        </p>
                      </div>
                      {maintenanceSettings.maintenance_auto_on_at && (
                        <button
                          type="button"
                          onClick={() => handleSetMaintenancePreset('on', null)}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Clear Start
                        </button>
                      )}
                    </div>

                    <input
                      type="datetime-local"
                      value={isoToLocalInputValue(maintenanceSettings.maintenance_auto_on_at)}
                      onChange={(e) =>
                        setMaintenanceSettings({
                          ...maintenanceSettings,
                          maintenance_auto_on_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                        })
                      }
                      className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                    />

                    {/* Quick Presets & Delta Fine-Tuning */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] uppercase font-bold text-gray-400 mr-1">Presets:</span>
                        {[3, 5, 10, 15, 20, 30, 60].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => handleSetMaintenancePreset('on', mins)}
                            className="px-2 py-0.5 rounded-md border border-gray-200 bg-white hover:bg-gray-100 text-[11px] font-semibold text-gray-700 cursor-pointer shadow-2xs"
                          >
                            +{mins < 60 ? `${mins}m` : '1h'}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] uppercase font-bold text-gray-400 mr-1">Fine-Tune:</span>
                        {[-5, -3, 3, 5].map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() => handleDeltaAdjust('on', delta)}
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold cursor-pointer shadow-2xs ${
                              delta < 0
                                ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                                : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {delta > 0 ? `+${delta}m` : `${delta}m`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 2. Scheduled Completion Time (Auto-OFF) */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <label className="block text-xs font-bold text-gray-800 uppercase tracking-wider">
                          2. Scheduled Completion Time (Auto-OFF)
                        </label>
                        <p className="text-[11px] text-gray-500">
                          Automatically restores candidate practice access at this time.
                        </p>
                      </div>
                      {maintenanceSettings.maintenance_auto_off_at && (
                        <button
                          type="button"
                          onClick={() => handleSetMaintenancePreset('off', null)}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Clear Expiration
                        </button>
                      )}
                    </div>

                    <input
                      type="datetime-local"
                      value={isoToLocalInputValue(maintenanceSettings.maintenance_auto_off_at)}
                      onChange={(e) =>
                        setMaintenanceSettings({
                          ...maintenanceSettings,
                          maintenance_auto_off_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                        })
                      }
                      className="w-full px-3.5 py-2 border border-gray-300 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                    />

                    {/* Quick Presets & Delta Fine-Tuning */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] uppercase font-bold text-gray-400 mr-1">Presets:</span>
                        {[3, 5, 10, 15, 20, 30, 60].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => handleSetMaintenancePreset('off', mins)}
                            className="px-2 py-0.5 rounded-md border border-gray-200 bg-white hover:bg-gray-100 text-[11px] font-semibold text-gray-700 cursor-pointer shadow-2xs"
                          >
                            +{mins < 60 ? `${mins}m` : '1h'}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] uppercase font-bold text-gray-400 mr-1">Fine-Tune:</span>
                        {[-5, -3, 3, 5].map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() => handleDeltaAdjust('off', delta)}
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold cursor-pointer shadow-2xs ${
                              delta < 0
                                ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                                : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {delta > 0 ? `+${delta}m` : `${delta}m`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                    <button
                      type="submit"
                      disabled={savingMaintenance || loadingMaintenance}
                      className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
                    >
                      {savingMaintenance ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>Saving Settings...</span>
                        </>
                      ) : (
                        <span>Save Maintenance Configuration</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={fetchMaintenanceData}
                      disabled={loadingMaintenance}
                      className="text-xs text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                      🔄 Refresh Status
                    </button>
                  </div>
                </form>
              </div>

              {/* CARD 2: GLOBAL CBT EXAMINATION CONFIGURATION (SUPER ADMIN) */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-6 sm:p-8 space-y-6">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 mb-2">
                    <span>🏛️</span>
                    <span>UTME Configuration</span>
                  </div>
                  <h3 className="text-lg font-bold text-gray-900">
                    Global CBT Simulation Rules
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Adjust default parameters for candidate mock exams. Settings are stored and dynamically referenced by the Quiz simulator.
                  </p>
                </div>

                {!isSuperAdmin ? (
                  <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
                    <span className="text-2xl">🔒</span>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Super Admin Access Required
                    </h4>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      Only Super Administrators can modify global examination duration, passing marks, and subject rules.
                    </p>
                  </div>
                ) : (
                  <>
                    {settingsSavedMsg && (
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-medium flex items-center gap-2">
                        <span>✓</span>
                        <span>{settingsSavedMsg}</span>
                      </div>
                    )}

                    <form onSubmit={handleSaveSettings} className="space-y-5 text-xs sm:text-sm">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                          Exam Duration (Minutes)
                        </label>
                        <input
                          type="number"
                          min="10"
                          max="300"
                          required
                          value={cbtSettings.examDuration}
                          onChange={(e) =>
                            setCbtSettings({
                              ...cbtSettings,
                              examDuration: parseInt(e.target.value, 10) || 120,
                            })
                          }
                          className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <p className="text-[11px] text-gray-400 mt-1">
                          Standard JAMB UTME duration is 120 minutes (2 hours). The countdown timer on Quiz.tsx will initialize with this duration.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                          Passing Threshold (%)
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          required
                          value={cbtSettings.passingThreshold}
                          onChange={(e) =>
                            setCbtSettings({
                              ...cbtSettings,
                              passingThreshold: parseInt(e.target.value, 10) || 50,
                            })
                          }
                          className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <p className="text-[11px] text-gray-400 mt-1">
                          Minimum aggregate percentage to classify candidate result as a Pass (Default: 50%).
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                          Target Questions Per Subject
                        </label>
                        <input
                          type="number"
                          min="5"
                          max="100"
                          required
                          value={cbtSettings.questionsPerSubject}
                          onChange={(e) =>
                            setCbtSettings({
                              ...cbtSettings,
                              questionsPerSubject: parseInt(e.target.value, 10) || 40,
                            })
                          }
                          className="w-full px-3.5 py-2 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <p className="text-[11px] text-gray-400 mt-1">
                          Number of questions expected for standard UTME subject testing (Default: 40 questions).
                        </p>
                      </div>

                      {cbtSettings.lastUpdated && (
                        <div className="text-[11px] text-gray-400 italic">
                          Last modified: {new Date(cbtSettings.lastUpdated).toLocaleString()}
                        </div>
                      )}

                      <div className="pt-3 flex flex-col sm:flex-row gap-3 border-t border-gray-100">
                        <button
                          type="submit"
                          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
                        >
                          Save Configuration
                        </button>
                        <button
                          type="button"
                          onClick={handleResetSettings}
                          className="px-4 py-2.5 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Reset to JAMB Defaults
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 6: MONETIZATION, PARTNERS & PAYOUT MANAGEMENT                   */}
      {/* ======================================================================= */}
      {activeTab === 'monetization' && (
        <div className="space-y-6">
          {!(canViewMonetization || canProcessPayouts || canManagePartners) ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-gray-200 shadow-sm space-y-3">
              <span className="text-4xl">🔒</span>
              <h2 className="text-xl font-extrabold text-gray-900">
                Monetization Access Restricted
              </h2>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                You do not have permission to view affiliate monetization metrics or process candidate payouts. Contact a Super Admin to request access.
              </p>
            </div>
          ) : (
            <>
              {/* Header Banner */}
              <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 mb-2">
                    <span>💰</span>
                    <span>Affiliate & Payout Management</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-gray-900">
                    Candidate Monetization Center
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-500 mt-1">
                    Manage affiliate program invitations, approve candidate withdrawals, and track commission rewards.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchAdminMonetizationData}
                    disabled={loadingAdminMonetization}
                    className="px-3.5 py-2 border border-gray-300 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer flex items-center gap-1.5"
                  >
                    <span className={loadingAdminMonetization ? 'animate-spin' : ''}>↻</span>
                    <span>Refresh</span>
                  </button>

                  {canManageMonetizationInvites && (
                    <button
                      type="button"
                      onClick={handleInviteAllProUsers}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                      title="Bulk send affiliate monetization invitations to all uninvited Pro candidates"
                    >
                      <span>⭐</span>
                      <span>Invite All Uninvited Pro Users</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Super Admin: Auto-Payout Settings Card */}
              {isSuperAdmin && (
                <form
                  onSubmit={handleSaveAutoPayoutSettings}
                  className="bg-white p-5 sm:p-6 rounded-2xl border border-emerald-200 shadow-2xs space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
                        <span>⚡</span>
                        <span>Automatic Paystack Payouts</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            autoPayoutEnabled
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {autoPayoutEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        When enabled, affiliate withdrawals up to the maximum threshold automatically execute via Paystack. Low Paystack balance falls back to manual admin transfer with instant alerts.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoPayoutEnabled((prev) => !prev)}
                      className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                        autoPayoutEnabled ? 'bg-emerald-600' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                          autoPayoutEnabled ? 'translate-x-7' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-2 border-t border-gray-100">
                    <div className="flex-1 max-w-xs">
                      <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1">
                        Max Auto-Payout Amount (₦)
                      </label>
                      <input
                        type="number"
                        min={500}
                        step={100}
                        value={autoPayoutMaxAmount}
                        onChange={(e) => setAutoPayoutMaxAmount(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-xl text-xs font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingAutoPayout}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {savingAutoPayout ? 'Saving...' : 'Save Auto-Payout Settings'}
                    </button>
                  </div>
                </form>
              )}

              {/* Action-Required Alert Banner (Targeted to Super Admin & can_process_payouts Admins) */}
              {canProcessPayouts && adminNotifications.length > 0 && (() => {
                const unresolved = adminNotifications.filter((n) => !n.is_resolved)
                const resolved = adminNotifications.filter((n) => n.is_resolved)

                return (
                  <div className="space-y-3">
                    {unresolved.length > 0 && (
                      <div className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs sm:text-sm font-black text-amber-900 uppercase tracking-wider flex items-center gap-2">
                            <span>🔔</span>
                            <span>Action-Required Payout Alerts ({unresolved.length})</span>
                          </h3>
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {unresolved.map((notif) => {
                            const isCritical = notif.severity === 'critical' || notif.type === 'PAYOUT_LOW_BALANCE' || notif.type === 'PAYOUT_FAILED'
                            const isReadByMe = currentUser?.id ? notif.read_by.includes(currentUser.id) : false
                            return (
                              <div
                                key={notif.id}
                                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                                  isCritical
                                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                                    : 'bg-white border-amber-200 text-gray-800'
                                }`}
                              >
                                <div className="space-y-0.5">
                                  <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                    <span>{isCritical ? '🚨' : '⏳'}</span>
                                    <span>{notif.title}</span>
                                    {!isReadByMe && (
                                      <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                                        New
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] opacity-90">{notif.message}</p>
                                  <div className="text-[10px] opacity-70 font-mono">
                                    {new Date(notif.created_at).toLocaleString('en-GB')}
                                  </div>
                                </div>
                                {!isReadByMe && (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkNotificationRead(notif.id)}
                                    className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/80 hover:bg-white border border-gray-300 text-gray-700 cursor-pointer"
                                  >
                                    Acknowledge
                                  </button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {resolved.length > 0 && (
                      <div className="bg-white border border-gray-200 rounded-2xl px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setShowResolvedAlerts((prev) => !prev)}
                          className="w-full flex items-center justify-between text-xs font-bold text-gray-600 hover:text-gray-900 cursor-pointer"
                        >
                          <span>✅ Recently Resolved Payout Alerts ({resolved.length})</span>
                          <span>{showResolvedAlerts ? 'Hide ▲' : 'Show ▼'}</span>
                        </button>
                        {showResolvedAlerts && (
                          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto border-t border-gray-100 pt-2">
                            {resolved.slice(0, 15).map((notif) => (
                              <div key={notif.id} className="text-[11px] text-gray-600 flex flex-col sm:flex-row sm:items-center justify-between gap-1 py-1 border-b border-gray-50 last:border-0">
                                <div>
                                  <span className="font-semibold text-gray-800">{notif.title}</span>
                                  {notif.resolved_note && <span className="text-gray-500"> - {notif.resolved_note}</span>}
                                </div>
                                <div className="text-[10px] font-mono text-gray-400 shrink-0">
                                  Settled by {notif.resolved_by_email || 'Admin'}
                                  {notif.resolved_at ? ` • ${new Date(notif.resolved_at).toLocaleDateString('en-GB')}` : ''}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Partner & Organization Management Section (Super Admin & can_manage_partners) */}
              {canManagePartners && (
                <div className="space-y-6">
                  {/* Auto-Approve Organization Sign-Ups Toggle (Super Admin) */}
                  {isSuperAdmin && (
                    <div className="bg-white p-5 rounded-2xl border border-indigo-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
                          <span>🏫</span>
                          <span>Auto-Approve Organization Sign-Ups</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              autoApproveOrgSignup
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {autoApproveOrgSignup ? 'ON (Instant Org Activation)' : 'OFF (Manual Review Queue)'}
                          </span>
                        </h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Recommended OFF: New Organization sign-ups are placed in the Pending Partner Applications queue for verification before unlocking ₦450/Pro partner rates.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingAutoApproveOrg}
                        onClick={handleToggleAutoApproveOrg}
                        className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                          autoApproveOrgSignup ? 'bg-indigo-600' : 'bg-gray-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                            autoApproveOrgSignup ? 'translate-x-7' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}

                  {/* Pending Partner & Organization Applications Queue */}
                  <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                      <div>
                        <h3 className="text-base font-bold text-gray-900">
                          Partner &amp; Organization Applications ({partnerApplications.filter((a) => a.status === 'pending').length} Pending)
                        </h3>
                        <p className="text-xs text-gray-500">
                          Review VIP Campus Creator and Organization / Coaching Center applications, customize rates, and approve or reject.
                        </p>
                      </div>
                    </div>

                    {partnerApplications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
                        No partner applications submitted yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[780px] text-left text-xs">
                          <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] border-b border-gray-200">
                            <tr>
                              <th className="py-3 px-3">Applicant / Brand</th>
                              <th className="py-3 px-3">Requested Tier</th>
                              <th className="py-3 px-3">Audience / Info</th>
                              <th className="py-3 px-3">Rate &amp; Mode</th>
                              <th className="py-3 px-3">Status</th>
                              <th className="py-3 px-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {partnerApplications.map((app) => {
                              const applicant = profiles.find((p) => p.id === app.user_id)
                              const defaultRate = app.requested_tier === 'coaching_center' ? '450' : '400'
                              return (
                                <tr key={app.id} className="hover:bg-gray-50/70">
                                  <td className="py-3 px-3">
                                    <div className="font-bold text-gray-900">{app.organization_or_brand_name}</div>
                                    <div className="text-[11px] text-gray-500">
                                      {applicant?.full_name || 'Candidate'} • {app.requested_label.toUpperCase()}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                        app.requested_tier === 'coaching_center'
                                          ? 'bg-indigo-100 text-indigo-800'
                                          : 'bg-purple-100 text-purple-800'
                                      }`}
                                    >
                                      {app.requested_tier === 'coaching_center' ? '🏫 Coaching Center' : '🌟 VIP Creator'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 max-w-[200px] text-gray-600">
                                    {app.audience_info || '-'}
                                  </td>
                                  <td className="py-3 px-3">
                                    {app.status === 'pending' ? (
                                      <div className="flex flex-col gap-1">
                                        <input
                                          type="number"
                                          placeholder={`₦${defaultRate}`}
                                          value={appReviewRate[app.id] ?? defaultRate}
                                          onChange={(e) =>
                                            setAppReviewRate((prev) => ({ ...prev, [app.id]: e.target.value }))
                                          }
                                          className="w-24 px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                                        />
                                        {app.requested_tier === 'coaching_center' && (
                                          <select
                                            value={appReviewMode[app.id] || app.preferred_settlement_mode || 'online_code'}
                                            onChange={(e) =>
                                              setAppReviewMode((prev) => ({
                                                ...prev,
                                                [app.id]: e.target.value as 'online_code' | 'bulk_cash' | 'both',
                                              }))
                                            }
                                            className="px-2 py-1 border border-gray-300 rounded text-[11px] bg-white"
                                          >
                                            <option value="online_code">Online Code</option>
                                            <option value="bulk_cash">Bulk Cash</option>
                                            <option value="both">Both</option>
                                          </select>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-[11px] text-gray-500">
                                        {app.reviewed_by_email ? `By ${app.reviewed_by_email}` : 'Reviewed'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                        app.status === 'approved'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : app.status === 'rejected'
                                          ? 'bg-rose-100 text-rose-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {app.status}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-right">
                                    {app.status === 'pending' ? (
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          disabled={partnerActionId === app.id}
                                          onClick={() => handleReviewPartnerApp(app, 'approved')}
                                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                                        >
                                          Approve
                                        </button>
                                        <button
                                          type="button"
                                          disabled={partnerActionId === app.id}
                                          onClick={() => handleReviewPartnerApp(app, 'rejected')}
                                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer disabled:opacity-50"
                                        >
                                          Reject
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[11px] text-gray-400 italic">
                                        {app.admin_note || 'Processed'}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Bulk Cash Settlement Batches Queue */}
                  <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden p-5 sm:p-6 space-y-4">
                    <div className="border-b border-gray-100 pb-3">
                      <h3 className="text-base font-bold text-gray-900">
                        Bulk Cash Settlement Batches ({bulkBatches.filter((b) => b.status === 'pending').length} Pending)
                      </h3>
                      <p className="text-xs text-gray-500">
                        Verify bank transfer receipts from Coaching Centers and upgrade all listed students to Pro in 1 click (no duplicate wallet credit is issued).
                      </p>
                    </div>

                    {bulkBatches.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
                        No bulk cash settlement batches submitted yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[780px] text-left text-xs">
                          <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] border-b border-gray-200">
                            <tr>
                              <th className="py-3 px-3">Organization</th>
                              <th className="py-3 px-3">Students &amp; Emails</th>
                              <th className="py-3 px-3">Financial Split</th>
                              <th className="py-3 px-3">Bank Receipt</th>
                              <th className="py-3 px-3">Status</th>
                              <th className="py-3 px-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {bulkBatches.map((batch) => (
                              <tr key={batch.id} className="hover:bg-gray-50/70">
                                <td className="py-3 px-3">
                                  <div className="font-bold text-gray-900">
                                    {batch.organization_name || 'Coaching Center'}
                                  </div>
                                  <div className="text-[11px] font-mono text-gray-500">{batch.center_email}</div>
                                </td>
                                <td className="py-3 px-3 max-w-[220px]">
                                  <div className="font-bold text-indigo-700">{batch.student_count} student(s)</div>
                                  <div className="text-[10px] font-mono text-gray-500 truncate" title={batch.student_emails.join(', ')}>
                                    {batch.student_emails.slice(0, 3).join(', ')}
                                    {batch.student_emails.length > 3 ? ` +${batch.student_emails.length - 3} more` : ''}
                                  </div>
                                </td>
                                <td className="py-3 px-3 font-mono text-[11px]">
                                  <div>Gross: ₦{Number(batch.gross_collected).toLocaleString()}</div>
                                  <div className="text-emerald-700 font-bold">Net Remitted: ₦{Number(batch.net_remitted_to_platform).toLocaleString()}</div>
                                </td>
                                <td className="py-3 px-3 font-mono text-[11px] text-gray-700">
                                  {batch.payment_receipt_note}
                                </td>
                                <td className="py-3 px-3">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                      batch.status === 'approved'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : batch.status === 'rejected'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {batch.status}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right">
                                  {batch.status === 'pending' ? (
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        disabled={partnerActionId === batch.id}
                                        onClick={() => handleProcessBulkBatch(batch, 'approved')}
                                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
                                      >
                                        ✓ Approve &amp; Upgrade All
                                      </button>
                                      <button
                                        type="button"
                                        disabled={partnerActionId === batch.id}
                                        onClick={() => handleProcessBulkBatch(batch, 'rejected')}
                                        className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer disabled:opacity-50"
                                      >
                                        Reject
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-gray-400">
                                      {batch.processed_by_email || 'Processed'}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Direct Account Label & Partner Configurator */}
                  <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
                      <div>
                        <h3 className="text-base font-bold text-gray-900">
                          Direct Account Label &amp; Partner Configurator
                        </h3>
                        <p className="text-xs text-gray-500">
                          Switch any account between Individual and Organization, toggle Organization features ON/OFF, or set custom partner rates.
                        </p>
                      </div>
                      <input
                        type="text"
                        value={directPartnerSearch}
                        onChange={(e) => setDirectPartnerSearch(e.target.value)}
                        placeholder="Search user by name or organization..."
                        className="w-full sm:w-64 px-3 py-1.5 border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    {directPartnerSearch.trim() && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {profiles
                          .filter((p) => {
                            const q = directPartnerSearch.trim().toLowerCase()
                            return (
                              (p.full_name || '').toLowerCase().includes(q) ||
                              (p.organization_name || '').toLowerCase().includes(q) ||
                              p.id.toLowerCase().includes(q)
                            )
                          })
                          .slice(0, 6)
                          .map((u) => (
                            <div
                              key={u.id}
                              className="p-3.5 rounded-xl border border-gray-200 bg-slate-50 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-gray-900 truncate">{u.full_name || 'Candidate'}</div>
                                <div className="text-[11px] text-gray-500 truncate">
                                  Label: <strong>{u.account_label || 'individual'}</strong> • Tier: <strong>{u.partner_tier || 'student'}</strong>
                                  {u.organization_name ? ` • ${u.organization_name}` : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setDirectPartnerEdit({
                                    userId: u.id,
                                    name: u.full_name || 'Candidate',
                                    accountLabel: u.account_label || 'individual',
                                    partnerTier: u.partner_tier || 'student',
                                    customRate: u.custom_commission_rate ? String(u.custom_commission_rate) : '',
                                    settlementMode: u.coaching_settlement_mode || 'online_code',
                                    orgName: u.organization_name || '',
                                  })
                                }
                                className="shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                              >
                                Configure
                              </button>
                            </div>
                          ))}
                      </div>
                    )}

                    {directPartnerEdit && (
                      <form
                        onSubmit={handleSaveDirectPartnerSettings}
                        className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-indigo-900">
                            Editing Partner Settings: {directPartnerEdit.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDirectPartnerEdit(null)}
                            className="text-xs text-gray-500 hover:text-gray-800 cursor-pointer"
                          >
                            Cancel ✕
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">Account Label</label>
                            <select
                              value={directPartnerEdit.accountLabel}
                              onChange={(e) =>
                                setDirectPartnerEdit((prev) =>
                                  prev ? { ...prev, accountLabel: e.target.value as 'individual' | 'organization' } : null
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                            >
                              <option value="individual">Individual</option>
                              <option value="organization">Organization</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">Partner Tier</label>
                            <select
                              value={directPartnerEdit.partnerTier}
                              onChange={(e) =>
                                setDirectPartnerEdit((prev) =>
                                  prev
                                    ? { ...prev, partnerTier: e.target.value as 'student' | 'creator' | 'coaching_center' }
                                    : null
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                            >
                              <option value="student">Student</option>
                              <option value="creator">VIP Creator</option>
                              <option value="coaching_center">Coaching Center</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">Custom Rate (₦)</label>
                            <input
                              type="number"
                              placeholder="Default"
                              value={directPartnerEdit.customRate}
                              onChange={(e) =>
                                setDirectPartnerEdit((prev) =>
                                  prev ? { ...prev, customRate: e.target.value } : null
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white font-mono"
                            />
                          </div>

                          {directPartnerEdit.partnerTier === 'coaching_center' && (
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">Settlement Mode</label>
                              <select
                                value={directPartnerEdit.settlementMode}
                                onChange={(e) =>
                                  setDirectPartnerEdit((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          settlementMode: e.target.value as 'online_code' | 'bulk_cash' | 'both',
                                        }
                                      : null
                                  )
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                              >
                                <option value="online_code">Online Code</option>
                                <option value="bulk_cash">Bulk Cash</option>
                                <option value="both">Both</option>
                              </select>
                            </div>
                          )}

                          {directPartnerEdit.accountLabel === 'organization' && (
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-gray-600 mb-1">Organization Name</label>
                              <input
                                type="text"
                                value={directPartnerEdit.orgName}
                                onChange={(e) =>
                                  setDirectPartnerEdit((prev) =>
                                    prev ? { ...prev, orgName: e.target.value } : null
                                  )
                                }
                                placeholder="Center Name"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                              />
                            </div>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={savingDirectPartner}
                          className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
                        >
                          {savingDirectPartner ? 'Saving...' : 'Save Account Partner Settings'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}

              {/* 4 Monetization Stat Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-400">
                    <span>Pending Withdrawals</span>
                    <span className="text-lg">⏳</span>
                  </div>
                  <div className="text-2xl font-black text-amber-600 font-mono">
                    {adminPendingPayoutsCount} Requests
                  </div>
                  <div className="text-[11px] text-gray-500 font-mono">
                    Sum: ₦{adminPayouts
                      .filter((p) => p.status === 'pending')
                      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
                      .toLocaleString()}
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-400">
                    <span>Total Paid Out</span>
                    <span className="text-lg">🏦</span>
                  </div>
                  <div className="text-2xl font-black text-gray-900 font-mono">
                    ₦{adminPayouts
                      .filter((p) => p.status === 'completed')
                      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
                      .toLocaleString()}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    {adminPayouts.filter((p) => p.status === 'completed').length} completed payouts
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-400">
                    <span>Active Affiliates</span>
                    <span className="text-lg">👥</span>
                  </div>
                  <div className="text-2xl font-black text-emerald-700 font-mono">
                    {profiles.filter((p) => p.monetization_status === 'active').length} Candidates
                  </div>
                  <div className="text-[11px] text-gray-500">
                    {profiles.filter((p) => p.monetization_status === 'invited').length} pending invitations
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-400">
                    <span>Total Commissions</span>
                    <span className="text-lg">📈</span>
                  </div>
                  <div className="text-2xl font-black text-gray-900 font-mono">
                    ₦{adminReferrals
                      .reduce((sum, r) => sum + (Number(r.reward_amount) || 250), 0)
                      .toLocaleString()}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    {adminReferrals.length} successful referrals
                  </div>
                </div>
              </div>

              {/* Payout Requests Queue Table */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden space-y-4 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-gray-900">
                      Payout Requests Queue
                    </h3>
                    <p className="text-xs text-gray-500">
                      Process candidate commission withdrawals. Approving marks the transfer as completed. Rejecting refunds the candidate wallet.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-gray-500">Status:</span>
                      <select
                        value={payoutStatusFilter}
                        onChange={(e) =>
                          setPayoutStatusFilter(
                            e.target.value as 'all' | 'pending' | 'processing' | 'completed' | 'failed' | 'rejected'
                          )
                        }
                        className="px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="all">All Payouts ({adminPayouts.length})</option>
                        <option value="pending">Pending ({adminPendingPayoutsCount})</option>
                        <option value="processing">Processing</option>
                        <option value="completed">Completed</option>
                        <option value="failed">Failed</option>
                        <option value="rejected">Rejected</option>
                      </select>
                  </div>
                </div>

                {loadingAdminMonetization ? (
                  <div className="p-12 text-center">
                    <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                    <p className="mt-3 text-xs text-gray-500">Loading payout records...</p>
                  </div>
                ) : adminPayouts.length === 0 ? (
                  <div className="p-12 text-center text-xs text-gray-400">
                    No payout records found in database.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-3 px-4">Candidate</th>
                          <th className="py-3 px-4">Amount</th>
                          <th className="py-3 px-4">Bank Details</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {adminPayouts
                          .filter((p) => payoutStatusFilter === 'all' || p.status === payoutStatusFilter)
                          .map((payout) => {
                            const candidate = profiles.find((prof) => prof.id === payout.user_id)
                            return (
                              <tr key={payout.id} className="hover:bg-gray-50/70 transition-colors">
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-gray-900">
                                    {candidate?.full_name || 'Candidate'}
                                  </div>
                                  <div className="text-[11px] font-mono text-gray-400">
                                    ID: {payout.user_id.slice(0, 8)}...
                                  </div>
                                </td>

                                <td className="py-3 px-4 font-black font-mono text-gray-900 text-sm">
                                  ₦{Number(payout.amount).toLocaleString()}
                                </td>

                                <td className="py-3 px-4">
                                  <div className="font-semibold text-gray-800">{payout.bank_name}</div>
                                  <div className="font-mono text-[11px] text-gray-600">
                                    {payout.account_number} ({payout.account_name})
                                  </div>
                                  {payout.status === 'pending' && payout.failure_reason && (
                                    <div className="mt-1 inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                                      ⚠️ {payout.failure_reason}
                                    </div>
                                  )}
                                  {payout.status === 'failed' && payout.failure_reason && (
                                    <div className="mt-1 text-[10px] text-rose-600 font-medium">
                                      Failed: {payout.failure_reason}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3 px-4 text-xs font-mono text-gray-500">
                                  {new Date(payout.created_at).toLocaleDateString('en-GB', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </td>

                                <td className="py-3 px-4 space-y-1">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                      payout.status === 'completed'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : payout.status === 'processing'
                                        ? 'bg-blue-100 text-blue-800 animate-pulse'
                                        : payout.status === 'rejected' || payout.status === 'failed'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {payout.status === 'processing' ? 'Processing via Paystack...' : payout.status}
                                  </span>

                                  {(payout.status === 'completed' || payout.status === 'failed' || payout.status === 'rejected') && (
                                    <div className="space-y-0.5 text-[10px] text-gray-500">
                                      {payout.payout_method && (
                                        <div className="font-semibold text-gray-700">
                                          {payout.payout_method === 'paystack_auto'
                                            ? '⚡ Auto Paystack'
                                            : payout.payout_method === 'paystack_admin'
                                            ? '⚡ Admin Paystack'
                                            : '🏦 Manual Bank'}
                                        </div>
                                      )}
                                      {(payout.manual_receipt_note || payout.transfer_reference) && (
                                        <div className="font-mono truncate max-w-[180px]" title={payout.manual_receipt_note || payout.transfer_reference || ''}>
                                          Ref: {payout.manual_receipt_note || payout.transfer_reference}
                                        </div>
                                      )}
                                      {payout.processed_by_email && (
                                        <div className="text-gray-500">
                                          Settled by: <span className="font-semibold">{payout.processed_by_email}</span>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3 px-4 text-right">
                                  {payout.status === 'pending' ? (
                                    canProcessPayouts ? (
                                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          disabled={payoutProcessingId === payout.id}
                                          onClick={() => handlePaystackAdminPayout(payout)}
                                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                          ⚡ Pay via Paystack
                                        </button>
                                        <button
                                          type="button"
                                          disabled={payoutProcessingId === payout.id}
                                          onClick={() =>
                                            setManualPayoutModal({
                                              payout,
                                              receiptNote: '',
                                              submitting: false,
                                              error: null,
                                            })
                                          }
                                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                          🏦 Mark Paid Manually
                                        </button>
                                        <button
                                          type="button"
                                          disabled={payoutProcessingId === payout.id}
                                          onClick={() => handleRejectPayout(payout)}
                                          className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                          Reject & Refund
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[11px] text-gray-400 italic">View Only</span>
                                    )
                                  ) : payout.status === 'processing' ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                      🔒 Locked ({payout.processed_by_email || 'Paystack'})
                                    </span>
                                  ) : payout.notes ? (
                                    <span className="text-[11px] text-gray-400 italic" title={payout.notes}>
                                      Note: {payout.notes}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-gray-400">Settled</span>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Active Affiliates & Wallets Overview */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden space-y-4 p-6">
                <div className="border-b border-gray-100 pb-3">
                  <h3 className="text-base sm:text-lg font-bold text-gray-900">
                    Affiliate Wallets & Referral Balances
                  </h3>
                  <p className="text-xs text-gray-500">
                    Live balance snapshot of registered candidates in the affiliate program.
                  </p>
                </div>

                {adminWallets.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    No active affiliate wallets initialized yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-3 px-4">Affiliate Candidate</th>
                          <th className="py-3 px-4">Referral Code</th>
                          <th className="py-3 px-4">Available Balance</th>
                          <th className="py-3 px-4">Total Earned</th>
                          <th className="py-3 px-4">Total Withdrawn</th>
                          <th className="py-3 px-4">Bank Account</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {adminWallets.map((w) => {
                          const candidate = profiles.find((prof) => prof.id === w.user_id)
                          return (
                            <tr key={w.id} className="hover:bg-gray-50/70 transition-colors">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-gray-900">
                                  {candidate?.full_name || 'Candidate'}
                                </div>
                                <div className="text-[11px] font-mono text-gray-400">
                                  ID: {w.user_id.slice(0, 8)}...
                                </div>
                              </td>

                              <td className="py-3 px-4 font-mono font-bold text-gray-800">
                                {candidate?.referral_code || 'Pending'}
                              </td>

                              <td className="py-3 px-4 font-mono font-bold text-emerald-700">
                                ₦{Number(w.balance || 0).toLocaleString()}
                              </td>

                              <td className="py-3 px-4 font-mono text-gray-700">
                                ₦{Number(w.total_earned || 0).toLocaleString()}
                              </td>

                              <td className="py-3 px-4 font-mono text-gray-500">
                                ₦{Number(w.total_withdrawn || 0).toLocaleString()}
                              </td>

                              <td className="py-3 px-4 text-xs text-gray-600">
                                {candidate?.bank_name ? (
                                  <span>{candidate.bank_name} (••••{candidate.account_number?.slice(-4)})</span>
                                ) : (
                                  <span className="text-gray-400 italic">Not set</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Wallet Financial Ledger (All Affiliates) */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden space-y-4 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                      <span>📜</span>
                      <span>Global Wallet Transactions Ledger</span>
                    </h3>
                    <p className="text-xs text-gray-500">
                      Immutable double-entry financial ledger of all candidate credits, debits, and refund transactions.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-gray-500">Type:</span>
                    <select
                      value={ledgerTypeFilter}
                      onChange={(e) => setLedgerTypeFilter(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="all">All Types ({adminTransactions.length})</option>
                      <option value="commission_credit">Commission Credits</option>
                      <option value="withdrawal_debit">Withdrawal Debits</option>
                      <option value="withdrawal_refund">Withdrawal Refunds</option>
                    </select>
                  </div>
                </div>

                {adminTransactions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    No wallet ledger records recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-3 px-4">Date & Time</th>
                          <th className="py-3 px-4">Candidate</th>
                          <th className="py-3 px-4">Type</th>
                          <th className="py-3 px-4">Description / Reference</th>
                          <th className="py-3 px-4 text-right">Amount</th>
                          <th className="py-3 px-4 text-right">Balance After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {adminTransactions
                          .filter((tx) => ledgerTypeFilter === 'all' || tx.type === ledgerTypeFilter)
                          .map((tx) => {
                            const candidate = profiles.find((prof) => prof.id === tx.user_id)
                            const isCredit = tx.type === 'commission_credit' || tx.type === 'withdrawal_refund'
                            return (
                              <tr key={tx.id} className="hover:bg-gray-50/70 transition-colors">
                                <td className="py-3 px-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                                  {new Date(tx.created_at).toLocaleDateString('en-GB', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-gray-900">
                                    {candidate?.full_name || 'Candidate'}
                                  </div>
                                  <div className="text-[10px] font-mono text-gray-400">
                                    ID: {tx.user_id.slice(0, 8)}...
                                  </div>
                                </td>
                                <td className="py-3 px-4">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                      tx.type === 'commission_credit'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : tx.type === 'withdrawal_debit'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-blue-100 text-blue-800'
                                    }`}
                                  >
                                    {tx.type.replace('_', ' ')}
                                  </span>
                                </td>
                                <td className="py-3 px-4 max-w-xs text-xs text-gray-700">
                                  <div>{tx.description}</div>
                                  {tx.reference && (
                                    <div className="text-[10px] text-gray-400 font-mono truncate">{tx.reference}</div>
                                  )}
                                </td>
                                <td className={`py-3 px-4 text-right font-mono font-bold whitespace-nowrap ${isCredit ? 'text-emerald-700' : 'text-rose-700'}`}>
                                  {isCredit ? '+' : '-'}₦{Number(tx.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-gray-900 whitespace-nowrap">
                                  ₦{Number(tx.balance_after).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Monetization & System Audit Trail */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden space-y-4 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                      <span>🛡️</span>
                      <span>Monetization & Affiliate Audit Trail</span>
                    </h3>
                    <p className="text-xs text-gray-500">
                      System-generated audit logs of all invite acceptances, referral signups, milestone tier changes, and payout lifecycle actions.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-gray-500">Event:</span>
                    <select
                      value={auditEventFilter}
                      onChange={(e) => setAuditEventFilter(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="all">All Events ({adminAuditLogs.length})</option>
                      <option value="INVITE_ACCEPTED">INVITE_ACCEPTED</option>
                      <option value="REFERRAL_REGISTERED">REFERRAL_REGISTERED</option>
                      <option value="COMMISSION_CREDITED">COMMISSION_CREDITED</option>
                      <option value="TIER_OFFER_UNLOCKED">TIER_OFFER_UNLOCKED</option>
                      <option value="TIER_OFFER_ACCEPTED">TIER_OFFER_ACCEPTED</option>
                      <option value="WITHDRAWAL_REQUESTED">WITHDRAWAL_REQUESTED</option>
                      <option value="WITHDRAWAL_APPROVED">WITHDRAWAL_APPROVED</option>
                      <option value="WITHDRAWAL_REJECTED">WITHDRAWAL_REJECTED</option>
                    </select>
                  </div>
                </div>

                {adminAuditLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    No monetization audit log records found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs sm:text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-3 px-4">Timestamp</th>
                          <th className="py-3 px-4">Event Type</th>
                          <th className="py-3 px-4">Target Candidate</th>
                          <th className="py-3 px-4">Event Details & Metadata</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {adminAuditLogs
                          .filter((log) => auditEventFilter === 'all' || log.event_type === auditEventFilter)
                          .map((log) => {
                            const target = profiles.find((prof) => prof.id === log.target_user_id)
                            return (
                              <tr key={log.id} className="hover:bg-gray-50/70 transition-colors">
                                <td className="py-3 px-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                                  {new Date(log.created_at).toLocaleDateString('en-GB', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}
                                </td>
                                <td className="py-3 px-4">
                                  <span
                                    className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                      log.event_type === 'COMMISSION_CREDITED'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : log.event_type.includes('TIER')
                                        ? 'bg-purple-100 text-purple-800'
                                        : log.event_type.includes('APPROVED')
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : log.event_type.includes('REJECTED')
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {log.event_type}
                                  </span>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-gray-900">
                                    {target?.full_name || 'Candidate'}
                                  </div>
                                  <div className="text-[10px] font-mono text-gray-400">
                                    ID: {log.target_user_id.slice(0, 8)}...
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-xs font-mono text-gray-600 max-w-md truncate">
                                  {typeof log.details === 'object'
                                    ? JSON.stringify(log.details)
                                    : String(log.details)}
                                </td>
                              </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SECTION 7: SYSTEM SECURITY & AUDIT CENTER (Super Admin Only)            */}
      {/* ======================================================================= */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {!isSuperAdmin ? (
            <div className="p-8 rounded-2xl bg-white border border-gray-200 text-center space-y-3">
              <div className="text-3xl">🔒</div>
              <h3 className="text-base font-bold text-gray-900">Restricted Access</h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Only Super Administrators have permission to view immutable system audit ledgers and authentication security logs.
              </p>
            </div>
          ) : (
            <>
              {/* Top Action Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base">🛡️</span>
                    <h2 className="text-sm sm:text-base font-bold text-gray-900">
                      Security & Immutable Audit Center
                    </h2>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-bold uppercase tracking-wider">
                      Super Admin
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Immutable database audit logs for role modifications, permission shifts, questions, bank details, and authentication telemetry.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={fetchSecurityAuditData}
                  disabled={loadingSecurityAudit}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span className={loadingSecurityAudit ? 'animate-spin' : ''}>🔄</span>
                  <span>Refresh Logs</span>
                </button>
              </div>

              {/* Suspicious Activity Anomaly Alert Banner */}
              {suspiciousLoginCount > 0 && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 flex items-start gap-3 shadow-xs animate-in fade-in duration-200">
                  <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center text-xl shrink-0">
                    🚨
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-bold flex items-center gap-2">
                      <span>Security Intrusion Alert</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 font-bold uppercase">
                        {suspiciousLoginCount} Suspicious Burst{suspiciousLoginCount > 1 ? 's' : ''} in last 24h
                      </span>
                    </div>
                    <p className="text-xs text-rose-800 mt-1 leading-relaxed">
                      Repeated failed login bursts (5+ attempts in 15 minutes) were flagged by the anomaly detection engine. Inspect the Authentication Audit Log below for source user agents and attempted candidate emails.
                    </p>
                  </div>
                </div>
              )}

              {/* ------------------------------------------------------------- */}
              {/* CARD 1: IMMUTABLE SYSTEM-WIDE AUDIT TRAIL                     */}
              {/* ------------------------------------------------------------- */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <span>📑</span>
                      <span>System Change Audit Trail (`system_audit_logs`)</span>
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Immutable record of administrative role changes, permission elevations, question updates, and bank account revisions.
                    </p>
                  </div>

                  {/* Filters & Search */}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={systemAuditFilter}
                      onChange={(e) => setSystemAuditFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="ALL">All Actions</option>
                      <option value="ADMIN_ROLE_CHANGED">Role Changes</option>
                      <option value="ADMIN_PERMISSIONS_CHANGED">Permission Changes</option>
                      <option value="PRO_TIER_CHANGED">Pro Tier Changes</option>
                      <option value="BANK_DETAILS_UPDATED">Bank Details</option>
                      <option value="SYSTEM_SETTING_UPDATED">System Settings</option>
                      <option value="QUESTION">Questions</option>
                    </select>

                    <input
                      type="text"
                      placeholder="Search actor or target..."
                      value={systemAuditSearch}
                      onChange={(e) => setSystemAuditSearch(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {loadingSecurityAudit ? (
                  <div className="p-8 text-center text-xs text-gray-400">Loading system audit records...</div>
                ) : systemAuditLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">No system audit records found.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[650px] text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Timestamp</th>
                          <th className="py-3 px-4">Actor</th>
                          <th className="py-3 px-4">Action</th>
                          <th className="py-3 px-4">Target Item</th>
                          <th className="py-3 px-4 text-right">Details & Diff</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-sans">
                        {systemAuditLogs
                          .filter((log) => {
                            if (systemAuditFilter !== 'ALL') {
                              if (systemAuditFilter === 'QUESTION') {
                                if (!log.action.startsWith('QUESTION_')) return false
                              } else if (log.action !== systemAuditFilter) {
                                return false
                              }
                            }
                            if (systemAuditSearch.trim()) {
                              const q = systemAuditSearch.toLowerCase()
                              const matchEmail = (log.actor_email || '').toLowerCase().includes(q)
                              const matchTarget = (log.target_label || '').toLowerCase().includes(q)
                              const matchAction = (log.action || '').toLowerCase().includes(q)
                              return matchEmail || matchTarget || matchAction
                            }
                            return true
                          })
                          .map((log) => {
                            const isExpanded = expandedDiffId === log.id
                            return (
                              <React.Fragment key={log.id}>
                                <tr className="hover:bg-gray-50/60 transition-colors">
                                  <td className="py-3 px-4 text-gray-600 whitespace-nowrap font-mono text-[11px]">
                                    {new Date(log.created_at).toLocaleString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      second: '2-digit',
                                    })}
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="font-semibold text-gray-900">
                                      {log.actor_email || (log.actor_id ? log.actor_id.slice(0, 8) + '...' : 'System Trigger')}
                                    </div>
                                    <span
                                      className={`text-[10px] px-1.5 py-0.2 rounded font-bold uppercase ${
                                        log.actor_role === 'super_admin'
                                          ? 'bg-purple-100 text-purple-700'
                                          : log.actor_role === 'admin'
                                          ? 'bg-blue-100 text-blue-700'
                                          : 'bg-gray-100 text-gray-600'
                                      }`}
                                    >
                                      {log.actor_role || 'system'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        log.action === 'ADMIN_ROLE_CHANGED'
                                          ? 'bg-purple-50 text-purple-800 border border-purple-200'
                                          : log.action === 'ADMIN_PERMISSIONS_CHANGED'
                                          ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                          : log.action === 'PRO_TIER_CHANGED'
                                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                          : log.action === 'BANK_DETAILS_UPDATED'
                                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                          : log.action === 'SYSTEM_SETTING_UPDATED'
                                          ? 'bg-slate-100 text-slate-800 border border-slate-200'
                                          : 'bg-teal-50 text-teal-800 border border-teal-200'
                                      }`}
                                    >
                                      {log.action}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="font-medium text-gray-800">
                                      {log.target_label || 'N/A'}
                                    </div>
                                    <span className="text-[10px] text-gray-400 font-mono">
                                      table: {log.target_table}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setExpandedDiffId(isExpanded ? null : log.id)}
                                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer"
                                    >
                                      {isExpanded ? 'Hide Diff' : 'View Diff'}
                                    </button>
                                  </td>
                                </tr>

                                {/* Expandable Diff Viewer */}
                                {isExpanded && (
                                  <tr className="bg-slate-50/80">
                                    <td colSpan={5} className="p-4 space-y-3">
                                      <div className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                                        Data State Transformation (Before ➔ After)
                                      </div>
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                          {/* Old Data */}
                                        <div className="space-y-1">
                                          <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">
                                            Previous State (Before)
                                          </span>
                                          <pre className="p-3 rounded-xl bg-white border border-rose-200 text-rose-950 font-mono text-[11px] max-h-48 overflow-y-auto whitespace-pre-wrap break-all">
                                            {log.old_data
                                              ? JSON.stringify(log.old_data, null, 2)
                                              : 'null (Initial Creation)'}
                                          </pre>
                                        </div>

                                        {/* New Data */}
                                        <div className="space-y-1">
                                          <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                                            Updated State (After)
                                          </span>
                                          <pre className="p-3 rounded-xl bg-white border border-emerald-200 text-emerald-950 font-mono text-[11px] max-h-48 overflow-y-auto whitespace-pre-wrap break-all">
                                            {log.new_data
                                              ? JSON.stringify(log.new_data, null, 2)
                                              : 'null (Deletion)'}
                                          </pre>
                                        </div>
                                      </div>

                                      {log.metadata && Object.keys(log.metadata).length > 0 && (
                                        <div className="pt-2 text-[11px] text-gray-500 font-mono">
                                          Metadata: {JSON.stringify(log.metadata)}
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* ------------------------------------------------------------- */}
              {/* CARD 2: AUTHENTICATION & LOGIN ACTIVITY LOGS                  */}
              {/* ------------------------------------------------------------- */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <span>🔑</span>
                      <span>Authentication & Login Log (`auth_audit_logs`)</span>
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      System-wide sign-in attempts, password reset requests, MFA enrollments, and intrusion anomalies.
                    </p>
                  </div>

                  {/* Filters & Search */}
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={authAuditFilter}
                      onChange={(e) => setAuthAuditFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="ALL">All Auth Events</option>
                      <option value="LOGIN_SUCCESS">Login Success</option>
                      <option value="LOGIN_FAILED">Login Failed</option>
                      <option value="MFA">MFA Events</option>
                      <option value="SUSPICIOUS">Suspicious Only</option>
                    </select>

                    <input
                      type="text"
                      placeholder="Search email or device..."
                      value={authAuditSearch}
                      onChange={(e) => setAuthAuditSearch(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {loadingSecurityAudit ? (
                  <div className="p-8 text-center text-xs text-gray-400">Loading auth audit records...</div>
                ) : authAuditLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">No authentication logs found.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[650px] text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Timestamp</th>
                          <th className="py-3 px-4">Attempted Email</th>
                          <th className="py-3 px-4">Event Type</th>
                          <th className="py-3 px-4">Device Summary</th>
                          <th className="py-3 px-4">Intrusion Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-sans">
                        {authAuditLogs
                          .filter((log) => {
                            if (authAuditFilter !== 'ALL') {
                              if (authAuditFilter === 'SUSPICIOUS') {
                                if (!log.is_suspicious) return false
                              } else if (authAuditFilter === 'MFA') {
                                if (!log.event_type.startsWith('MFA_')) return false
                              } else if (log.event_type !== authAuditFilter) {
                                return false
                              }
                            }
                            if (authAuditSearch.trim()) {
                              const q = authAuditSearch.toLowerCase()
                              const matchEmail = (log.email_attempted || '').toLowerCase().includes(q)
                              const matchDevice = (log.device_summary || '').toLowerCase().includes(q)
                              return matchEmail || matchDevice
                            }
                            return true
                          })
                          .map((log) => (
                            <tr key={log.id} className="hover:bg-gray-50/60 transition-colors">
                              <td className="py-3 px-4 text-gray-600 whitespace-nowrap font-mono text-[11px]">
                                {new Date(log.created_at).toLocaleString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })}
                              </td>
                              <td className="py-3 px-4 font-semibold text-gray-900 font-mono">
                                {log.email_attempted || 'Anonymous / Unspecified'}
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    log.event_type === 'LOGIN_SUCCESS' || log.event_type === 'MFA_VERIFIED' || log.event_type === 'MFA_ENROLLED'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : log.event_type === 'LOGIN_FAILED' || log.event_type === 'MFA_CHALLENGE_FAILED'
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                                  }`}
                                >
                                  {log.event_type}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-gray-700 font-medium">
                                {log.device_summary || 'Web Browser'}
                              </td>
                              <td className="py-3 px-4">
                                {log.is_suspicious ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300 animate-pulse flex items-center gap-1 w-fit">
                                    <span>⚠️</span>
                                    <span>Suspicious Burst</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-gray-400">Normal</span>
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL 1: SAFETY CONFIRMATION FOR ACCOUNT DELETION                       */}
      {/* ======================================================================= */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-[95%] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-gray-200 text-center animate-in fade-in zoom-in-95 duration-150 mx-auto">
            <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 text-2xl flex items-center justify-center mx-auto mb-4">
              ⚠️
            </div>
            <h3 className="text-lg font-bold text-gray-900">Permanently Delete Candidate?</h3>
            <p className="text-xs text-gray-600 mt-2 leading-relaxed">
              Are you sure you want to delete the account for{' '}
              <strong className="text-gray-900">
                {userToDelete.full_name || 'this candidate'}
              </strong>{' '}
              (ID: <span className="font-mono text-gray-500">{userToDelete.id.slice(0, 8)}...</span>)?
            </p>
            <p className="text-[11px] text-red-600 mt-2 font-medium">
              This action will permanently delete their profile and associated mock exam scores.
            </p>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => setUserToDelete(null)}
                className="flex-1 py-2 px-4 border border-gray-300 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={handleConfirmDeleteUser}
                className="flex-1 py-2 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {deletingUser ? 'Deleting...' : 'Yes, Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL 2: BULK WIPE SUBJECT QUESTIONS (Super Admin Only)                 */}
      {/* ======================================================================= */}
      {showBulkWipeModal && activeSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-[95%] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-2xl border border-red-200 text-center animate-in fade-in zoom-in-95 duration-150 mx-auto">
            <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 text-2xl flex items-center justify-center mx-auto mb-4">
              🗑️
            </div>
            <h3 className="text-lg font-extrabold text-gray-900">
              Bulk Wipe: {activeSubject.name}
            </h3>
            <p className="text-xs text-gray-600 mt-2 leading-relaxed">
              This will permanently delete all <strong className="text-red-700 font-mono">{questions.length}</strong> questions
              currently in the question bank for <strong>{activeSubject.name}</strong>.
            </p>

            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-left text-xs text-red-800">
              To proceed, please type <strong className="font-mono text-black">{activeSubject.name}</strong> below:
            </div>

            <input
              type="text"
              placeholder={`Type "${activeSubject.name}" to confirm`}
              value={wipeConfirmationInput}
              onChange={(e) => setWipeConfirmationInput(e.target.value)}
              className="mt-3 w-full px-3.5 py-2 border border-gray-300 rounded-lg text-xs text-center font-bold focus:outline-none focus:ring-2 focus:ring-red-500"
            />

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={wipingSubject}
                onClick={() => {
                  setShowBulkWipeModal(false)
                  setWipeConfirmationInput('')
                }}
                className="flex-1 py-2 px-4 border border-gray-300 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  wipingSubject ||
                  wipeConfirmationInput.trim().toLowerCase() !== activeSubject.name.toLowerCase()
                }
                onClick={handleBulkWipeSubjectQuestions}
                className="flex-1 py-2 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-40"
              >
                {wipingSubject ? 'Wiping...' : 'Confirm Bulk Wipe'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL 3: BULK CSV UPLOAD                                                */}
      {/* ======================================================================= */}
      {showBulkUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-[95%] sm:w-full max-w-3xl max-h-[90dvh] overflow-y-auto p-5 sm:p-8 shadow-2xl border border-gray-200 my-4 sm:my-8 space-y-5 animate-in fade-in zoom-in-95 duration-150 mx-auto">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center text-lg">
                  📂
                </span>
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Bulk CSV Question Bank Importer</h3>
                  <p className="text-xs text-gray-500">
                    Upload multiple UTME questions at once and map them automatically to registered subjects.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  if (!uploadingCsv) setShowBulkUploadModal(false)
                }}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>

            {bulkError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
                <span className="text-red-500 text-base leading-none">⚠️</span>
                <div className="flex-1 font-medium">{bulkError}</div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <div className="text-xs font-semibold text-slate-700">Required CSV Column Format (11 Columns):</div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Subject, Topic, Question Text, Option A, Option B, Option C, Option D, Correct Option, Explanation, Exam Year, Image URL
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="w-full sm:w-auto px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>📥</span>
                <span>Download Template</span>
              </button>
            </div>

            <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-emerald-500 hover:bg-emerald-50/20 transition-all">
              <input
                type="file"
                id="csv-file-input"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
                disabled={uploadingCsv}
              />
              <label
                htmlFor="csv-file-input"
                className="cursor-pointer flex flex-col items-center justify-center space-y-2"
              >
                <span className="text-3xl">📄</span>
                <span className="text-xs sm:text-sm font-semibold text-gray-700">
                  {csvFileName ? `Selected: ${csvFileName}` : 'Click here or drag a .csv file to parse questions'}
                </span>
                <span className="text-[11px] text-gray-400">
                  Supports comma-separated values with quoted strings
                </span>
              </label>
            </div>

            {parsingCsv && (
              <div className="py-6 text-center">
                <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p className="mt-2 text-xs text-gray-500 font-medium">Parsing and validating rows...</p>
              </div>
            )}

            {parsedQuestions.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-700">Parsed Questions:</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      {validCount} Valid
                    </span>
                    {invalidCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                        {invalidCount} Invalid
                      </span>
                    )}
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100 text-xs">
                  {parsedQuestions.map((q) => (
                    <div
                      key={q.rowNumber}
                      className={`p-3 flex items-start justify-between gap-3 ${
                        q.isValid ? 'bg-white' : 'bg-red-50/50'
                      }`}
                    >
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="font-mono text-[10px] text-gray-400">Row {q.rowNumber}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              q.subjectId ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {q.subjectName} ({q.rawSubject})
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800">
                            Topic: {q.topicName || q.rawTopic || 'General'}
                          </span>
                          {q.examYear && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800">
                              Year: {q.examYear}
                            </span>
                          )}
                          {q.correctOption && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-700">
                              Correct: {q.correctOption}
                            </span>
                          )}
                        </div>

                        <p className="font-medium text-gray-900 line-clamp-2">{q.questionText}</p>

                        {q.imageUrl && (
                          <div className="text-[11px] text-emerald-700 flex items-center gap-1.5 font-medium">
                            <span>🖼️ Diagram:</span>
                            <span className="font-mono text-gray-600 truncate max-w-sm">{q.imageUrl}</span>
                          </div>
                        )}

                        <div className="text-[11px] text-gray-500 truncate">
                          A: {q.optionA} | B: {q.optionB} | C: {q.optionC} | D: {q.optionD}
                        </div>

                        {!q.isValid && (
                          <div className="text-red-600 font-medium text-[11px] flex items-center gap-1">
                            <span>⚠️</span>
                            <span>{q.validationError}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-gray-100">
              <div className="text-xs text-gray-500">
                {validCount > 0 ? (
                  <span>
                    Ready to insert <strong className="text-emerald-700">{validCount}</strong> verified questions.
                  </span>
                ) : (
                  <span>Select a valid CSV file to preview.</span>
                )}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={uploadingCsv}
                  onClick={() => setShowBulkUploadModal(false)}
                  className="flex-1 sm:flex-none px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={validCount === 0 || uploadingCsv}
                  onClick={handleBatchInsertQuestions}
                  className="flex-1 sm:flex-none px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs sm:text-sm font-semibold shadow-sm transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {uploadingCsv ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Inserting Questions...</span>
                    </>
                  ) : (
                    `Confirm & Import ${validCount} Questions`
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL 4: ADD / EDIT SINGLE QUESTION                                    */}
      {/* ======================================================================= */}
      {showAddQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-[95%] sm:w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-5 sm:p-8 shadow-2xl border border-gray-200 my-4 sm:my-8 mx-auto">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {editingQuestionId ? 'Edit UTME Question' : 'Add New UTME Question'}
                </h3>
                <p className="text-xs text-gray-500">
                  {editingQuestionId
                    ? 'Update question stem, diagram, choices, or explanation.'
                    : 'Provide verified past question stem, options, diagram, and explanation.'}
                </p>
              </div>
              <button
                onClick={() => setShowAddQuestionModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveQuestion} className="mt-4 space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Target Subject</label>
                  <select
                    value={newSubjectId}
                    onChange={(e) => setNewSubjectId(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Topic (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Organic Chemistry"
                    value={newTopicName}
                    onChange={(e) => setNewTopicName(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Exam Year (Optional)</label>
                  <input
                    type="number"
                    placeholder="e.g. 2024"
                    value={newExamYear}
                    onChange={(e) => setNewExamYear(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Question Text</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Type the full question prompt or problem statement here..."
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Question Diagram / Image URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="e.g. https://example.com/diagram.png (leave blank if question has no diagram)"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {newImageUrl.trim() && (
                  <div className="mt-2 p-2 bg-gray-50 border border-gray-200 rounded-lg flex items-center gap-3">
                    <img
                      src={newImageUrl.trim()}
                      alt="Diagram Preview"
                      className="h-16 w-auto max-w-[120px] object-contain rounded border border-gray-200 bg-white"
                      onError={(e) => {
                        ;(e.target as HTMLImageElement).style.display = 'none'
                      }}
                    />
                    <span className="text-[11px] text-gray-500 truncate">
                      Diagram preview. Ensure image is publicly accessible.
                    </span>
                  </div>
                )}
              </div>

              {/* Options A through D */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Option A</label>
                  <input
                    type="text"
                    required
                    placeholder="First choice"
                    value={newOptionA}
                    onChange={(e) => setNewOptionA(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Option B</label>
                  <input
                    type="text"
                    required
                    placeholder="Second choice"
                    value={newOptionB}
                    onChange={(e) => setNewOptionB(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Option C</label>
                  <input
                    type="text"
                    required
                    placeholder="Third choice"
                    value={newOptionC}
                    onChange={(e) => setNewOptionC(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Option D</label>
                  <input
                    type="text"
                    required
                    placeholder="Fourth choice"
                    value={newOptionD}
                    onChange={(e) => setNewOptionD(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Correct Option Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Correct Option</label>
                <div className="flex gap-4">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                    <label key={opt} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="correct_option"
                        value={opt}
                        checked={newCorrectOption === opt}
                        onChange={() => setNewCorrectOption(opt)}
                        className="text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="font-bold text-gray-800">Option {opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Detailed Explanation (Shown to students in review mode)
                </label>
                <textarea
                  rows={2}
                  placeholder="Explain the solution step-by-step..."
                  value={newExplanation}
                  onChange={(e) => setNewExplanation(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowAddQuestionModal(false)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingQuestion}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs sm:text-sm font-semibold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submittingQuestion
                    ? editingQuestionId
                      ? 'Updating...'
                      : 'Saving to Database...'
                    : editingQuestionId
                    ? 'Update Question'
                    : 'Save Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL: DIRECT MESSAGE CANDIDATE                                         */}
      {/* ======================================================================= */}
      {dmTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-2xl border border-gray-200 w-[95%] sm:w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] mx-auto">
            <div className="p-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <span>💬</span>
                  <span>Send Direct Message</span>
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  To: <strong className="text-white">{dmTargetUser.full_name || 'Candidate'}</strong> ({dmTargetUser.track} Track)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDmTargetUser(null)}
                className="w-8 h-8 rounded-full bg-black/10 hover:bg-black/20 text-white flex items-center justify-center cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSendDirectMessage} className="p-5 space-y-4 overflow-y-auto flex-1">
              {dmError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {dmError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Subject / Heading
                </label>
                <input
                  type="text"
                  value={dmSubject}
                  onChange={(e) => setDmSubject(e.target.value)}
                  placeholder="e.g. Important Update regarding your CBT performance"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Message Content
                </label>
                <textarea
                  rows={4}
                  value={dmMessage}
                  onChange={(e) => setDmMessage(e.target.value)}
                  placeholder="Type your message to the candidate here..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  This message creates a ticket thread and triggers an unread notification badge on the candidate's dashboard.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setDmTargetUser(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingDm}
                  className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  {sendingDm ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL: CREATE / EDIT NOTICE                                             */}
      {/* ======================================================================= */}
      {showNoticeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-2xl border border-gray-200 w-[95%] sm:w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] mx-auto">
            <div className="p-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <span>📢</span>
                  <span>{editingNotice ? 'Edit Announcement' : 'Post New Announcement'}</span>
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Broadcasted across all student and candidate dashboards
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNoticeModal(false)}
                className="w-8 h-8 rounded-full bg-black/10 hover:bg-black/20 text-white flex items-center justify-center cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveNotice} className="p-5 space-y-4 overflow-y-auto flex-1">
              {noticeError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {noticeError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="e.g. 2025 JAMB Registration Commences"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Announcement Details
                </label>
                <textarea
                  rows={5}
                  value={noticeContent}
                  onChange={(e) => setNoticeContent(e.target.value)}
                  placeholder="Write the full announcement text here..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowNoticeModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  {savingNotice ? 'Saving...' : editingNotice ? 'Update Announcement' : 'Publish Announcement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL: DELETE NOTICE CONFIRMATION                                       */}
      {/* ======================================================================= */}
      {noticeToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-2xl border border-gray-200 w-[95%] sm:w-full max-w-sm max-h-[90dvh] overflow-y-auto p-6 shadow-2xl space-y-4 mx-auto">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto text-2xl font-bold">
              🗑️
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-gray-900">Delete Announcement</h3>
              <p className="text-xs text-gray-500">
                Are you sure you want to delete <strong className="text-gray-800">"{noticeToDelete.title}"</strong>? This will remove it from all candidate feeds.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setNoticeToDelete(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteNotice}
                disabled={deletingNotice}
                className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-red-600 hover:bg-red-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {deletingNotice ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ======================================================================= */}
      {/* MODAL: RECORD MANUAL BANK PAYOUT                                        */}
      {/* ======================================================================= */}
      {manualPayoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-2xl border border-gray-200 w-[95%] sm:w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] mx-auto">
            <div className="p-5 bg-gradient-to-r from-indigo-600 to-slate-800 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <span>🏦</span>
                  <span>Record Manual Bank Payout</span>
                </h3>
                <p className="text-xs text-indigo-100 mt-0.5">
                  Confirm bank transfer &amp; resolve payout alerts
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualPayoutModal(null)}
                className="w-8 h-8 rounded-full bg-black/10 hover:bg-black/20 text-white flex items-center justify-center cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleManualPayoutSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Amount to Transfer:</span>
                  <span className="font-black font-mono text-gray-900 text-sm">
                    ₦{Number(manualPayoutModal.payout.amount).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Bank:</span>
                  <span className="font-semibold text-gray-800">{manualPayoutModal.payout.bank_name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Account:</span>
                  <span className="font-mono text-gray-800">
                    {manualPayoutModal.payout.account_number} • {manualPayoutModal.payout.account_name}
                  </span>
                </div>
              </div>

              {manualPayoutModal.error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {manualPayoutModal.error}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Bank Transfer Session ID / Receipt Note <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={manualPayoutModal.receiptNote}
                  onChange={(e) =>
                    setManualPayoutModal((prev) =>
                      prev ? { ...prev, receiptNote: e.target.value, error: null } : null
                    )
                  }
                  placeholder="e.g. NIP-000014261125-9832 or GTB Transfer Ref"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                  minLength={4}
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Recorded permanently in the financial audit log and visible to all admins to prevent duplicate transfers.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setManualPayoutModal(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={manualPayoutModal.submitting}
                  className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs cursor-pointer transition-colors disabled:opacity-50"
                >
                  {manualPayoutModal.submitting ? 'Recording...' : 'Confirm Paid Manually'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Admin
