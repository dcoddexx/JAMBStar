export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          full_name: string | null
          avatar_url: string | null
          track: 'Science' | 'Arts' | 'Commercial'
          gender: 'male' | 'female'
          tier: 'free' | 'pro'
          is_pro: boolean
          role: 'student' | 'admin' | 'super_admin'
          can_post_notices: boolean
          can_manage_users: boolean
          can_manage_questions: boolean
          can_manage_pro?: boolean
          can_manage_monetization_invites?: boolean
          can_view_monetization?: boolean
          can_manage_maintenance?: boolean
          can_process_payouts?: boolean
          can_manage_partners?: boolean
          can_manage_notifications?: boolean
          onboarding_completed?: boolean
          paystack_recipient_code?: string | null
          account_label?: 'individual' | 'organization'
          partner_tier?: 'student' | 'creator' | 'coaching_center'
          organization_name?: string | null
          coaching_settlement_mode?: 'online_code' | 'bulk_cash' | 'both' | null
          custom_commission_rate?: number | null
          creator_milestones_awarded?: string[]
          monetization_status: 'none' | 'invited' | 'active' | 'declined'
          monetization_invited_at: string | null
          referral_code: string | null
          referred_by: string | null
          current_reward_rate: number
          pending_tier_offer: number | null
          bank_name: string | null
          bank_code: string | null
          account_number: string | null
          account_name: string | null
          bank_details_updated_at: string | null
          bank_updated_at: string | null
          last_read_notices: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          full_name?: string | null
          avatar_url?: string | null
          track: 'Science' | 'Arts' | 'Commercial'
          gender?: 'male' | 'female'
          tier?: 'free' | 'pro'
          is_pro?: boolean
          role?: 'student' | 'admin' | 'super_admin'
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
          onboarding_completed?: boolean
          paystack_recipient_code?: string | null
          monetization_status?: 'none' | 'invited' | 'active' | 'declined'
          monetization_invited_at?: string | null
          referral_code?: string | null
          referred_by?: string | null
          current_reward_rate?: number
          pending_tier_offer?: number | null
          bank_name?: string | null
          bank_code?: string | null
          account_number?: string | null
          account_name?: string | null
          bank_details_updated_at?: string | null
          bank_updated_at?: string | null
          last_read_notices?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          full_name?: string | null
          avatar_url?: string | null
          track?: 'Science' | 'Arts' | 'Commercial'
          gender?: 'male' | 'female'
          tier?: 'free' | 'pro'
          is_pro?: boolean
          role?: 'student' | 'admin' | 'super_admin'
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
          onboarding_completed?: boolean
          paystack_recipient_code?: string | null
          monetization_status?: 'none' | 'invited' | 'active' | 'declined'
          monetization_invited_at?: string | null
          referral_code?: string | null
          referred_by?: string | null
          current_reward_rate?: number
          pending_tier_offer?: number | null
          bank_name?: string | null
          bank_code?: string | null
          account_number?: string | null
          account_name?: string | null
          bank_details_updated_at?: string | null
          bank_updated_at?: string | null
          last_read_notices?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      subjects: {
        Row: {
          id: string
          name: string
          code: string
          description: string | null
          icon: string | null
          is_compulsory: boolean
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          code: string
          description?: string | null
          icon?: string | null
          is_compulsory?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          code?: string
          description?: string | null
          icon?: string | null
          is_compulsory?: boolean
          created_at?: string
        }
      }
      topics: {
        Row: {
          id: string
          subject_id: string
          name: string
          code: string | null
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          subject_id: string
          name: string
          code?: string | null
          description?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          subject_id?: string
          name?: string
          code?: string | null
          description?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      subtopics: {
        Row: {
          id: string
          topic_id: string
          name: string
          description: string | null
          created_at: string
        }
        Insert: {
          id?: string
          topic_id: string
          name: string
          description?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          topic_id?: string
          name?: string
          description?: string | null
          created_at?: string
        }
      }
      questions: {
        Row: {
          id: string
          subject_id: string
          topic_id: string | null
          subtopic_id: string | null
          question_text: string
          option_a: string
          option_b: string
          option_c: string
          option_d: string
          correct_option: 'A' | 'B' | 'C' | 'D'
          explanation: string | null
          exam_year: number | null
          image_url: string | null
          difficulty_level: 'easy' | 'medium' | 'hard' | null
          created_at: string
        }
        Insert: {
          id?: string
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
          image_url?: string | null
          difficulty_level?: 'easy' | 'medium' | 'hard' | null
          created_at?: string
        }
        Update: {
          id?: string
          subject_id?: string
          topic_id?: string | null
          subtopic_id?: string | null
          question_text?: string
          option_a?: string
          option_b?: string
          option_c?: string
          option_d?: string
          correct_option?: 'A' | 'B' | 'C' | 'D'
          explanation?: string | null
          exam_year?: number | null
          image_url?: string | null
          difficulty_level?: 'easy' | 'medium' | 'hard' | null
          created_at?: string
        }
      }
      quiz_results: {
        Row: {
          id: string
          user_id: string
          subject_id: string
          score: number
          total_questions: number
          timestamp: string
        }
        Insert: {
          id?: string
          user_id: string
          subject_id: string
          score: number
          total_questions: number
          timestamp?: string
        }
        Update: {
          id?: string
          user_id?: string
          subject_id?: string
          score?: number
          total_questions?: number
          timestamp?: string
        }
      }
      support_tickets: {
        Row: {
          id: string
          user_id: string | null
          guest_name: string | null
          guest_email: string | null
          subject: string
          category: string
          status: 'open' | 'resolved'
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string | null
          guest_name?: string | null
          guest_email?: string | null
          subject: string
          category: string
          status?: 'open' | 'resolved'
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string | null
          guest_name?: string | null
          guest_email?: string | null
          subject?: string
          category?: string
          status?: 'open' | 'resolved'
          created_at?: string
          updated_at?: string
        }
      }
      ticket_messages: {
        Row: {
          id: string
          ticket_id: string
          sender_id: string | null
          sender_name: string | null
          message: string
          is_read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          ticket_id: string
          sender_id?: string | null
          sender_name?: string | null
          message: string
          is_read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          ticket_id?: string
          sender_id?: string | null
          sender_name?: string | null
          message?: string
          is_read?: boolean
          created_at?: string
        }
      }
      notices: {
        Row: {
          id: string
          title: string
          content: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          content: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          content?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      wallets: {
        Row: {
          id: string
          user_id: string
          balance: number
          total_earned: number
          total_withdrawn: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          balance?: number
          total_earned?: number
          total_withdrawn?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          balance?: number
          total_earned?: number
          total_withdrawn?: number
          created_at?: string
          updated_at?: string
        }
      }
      referrals: {
        Row: {
          id: string
          referrer_id: string
          referred_id: string
          reward_amount: number
          status: 'pending' | 'completed' | 'cancelled' | 'bulk_cash_settled'
          payment_reference: string | null
          created_at: string
        }
        Insert: {
          id?: string
          referrer_id: string
          referred_id: string
          reward_amount?: number
          status?: 'pending' | 'completed' | 'cancelled' | 'bulk_cash_settled'
          payment_reference?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          referrer_id?: string
          referred_id?: string
          reward_amount?: number
          status?: 'pending' | 'completed' | 'cancelled' | 'bulk_cash_settled'
          payment_reference?: string | null
          created_at?: string
        }
      }
      payouts: {
        Row: {
          id: string
          user_id: string
          amount: number
          bank_name: string
          bank_code: string
          account_number: string
          account_name: string
          status: 'pending' | 'processing' | 'completed' | 'rejected' | 'failed'
          reference: string | null
          payout_method?: 'paystack_auto' | 'paystack_admin' | 'manual_bank' | null
          transfer_reference?: string | null
          paystack_transfer_code?: string | null
          manual_receipt_note?: string | null
          failure_reason?: string | null
          processed_at: string | null
          processed_by: string | null
          processed_by_email?: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          amount: number
          bank_name: string
          bank_code: string
          account_number: string
          account_name: string
          status?: 'pending' | 'processing' | 'completed' | 'rejected' | 'failed'
          reference?: string | null
          payout_method?: 'paystack_auto' | 'paystack_admin' | 'manual_bank' | null
          transfer_reference?: string | null
          paystack_transfer_code?: string | null
          manual_receipt_note?: string | null
          failure_reason?: string | null
          processed_at?: string | null
          processed_by?: string | null
          processed_by_email?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          amount?: number
          bank_name?: string
          bank_code?: string
          account_number?: string
          account_name?: string
          status?: 'pending' | 'processing' | 'completed' | 'rejected' | 'failed'
          reference?: string | null
          payout_method?: 'paystack_auto' | 'paystack_admin' | 'manual_bank' | null
          transfer_reference?: string | null
          paystack_transfer_code?: string | null
          manual_receipt_note?: string | null
          failure_reason?: string | null
          processed_at?: string | null
          processed_by?: string | null
          processed_by_email?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      admin_notifications: {
        Row: {
          id: string
          payout_id: string | null
          type: 'PAYOUT_LOW_BALANCE' | 'PAYOUT_PENDING_REVIEW' | 'PAYOUT_FAILED' | 'PARTNER_APPLICATION' | 'BULK_BATCH_SUBMITTED'
          title: string
          message: string
          severity: 'warning' | 'critical' | 'info'
          read_by: string[]
          is_resolved: boolean
          resolved_by: string | null
          resolved_by_email: string | null
          resolved_note: string | null
          resolved_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          payout_id?: string | null
          type: 'PAYOUT_LOW_BALANCE' | 'PAYOUT_PENDING_REVIEW' | 'PAYOUT_FAILED' | 'PARTNER_APPLICATION' | 'BULK_BATCH_SUBMITTED'
          title: string
          message: string
          severity?: 'warning' | 'critical' | 'info'
          read_by?: string[]
          is_resolved?: boolean
          resolved_by?: string | null
          resolved_by_email?: string | null
          resolved_note?: string | null
          resolved_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          payout_id?: string | null
          type?: 'PAYOUT_LOW_BALANCE' | 'PAYOUT_PENDING_REVIEW' | 'PAYOUT_FAILED'
          title?: string
          message?: string
          severity?: 'warning' | 'critical' | 'info'
          read_by?: string[]
          is_resolved?: boolean
          resolved_by?: string | null
          resolved_by_email?: string | null
          resolved_note?: string | null
          resolved_at?: string | null
          created_at?: string
        }
      }
      system_settings: {
        Row: {
          id: string
          is_maintenance: boolean
          maintenance_message: string
          maintenance_auto_on_at: string | null
          maintenance_auto_off_at: string | null
          auto_payout_enabled?: boolean
          auto_payout_max_amount?: number
          auto_approve_org_signup?: boolean
          admin_email_alerts_enabled?: boolean
          admin_alert_recipient_email?: string
          email_alert_new_signup?: boolean
          email_alert_pro_upgrade?: boolean
          email_alert_partner_request?: boolean
          email_alert_withdrawal?: boolean
          email_alert_support_inquiry?: boolean
          email_alert_security?: boolean
          updated_at: string
        }
        Insert: {
          id?: string
          is_maintenance?: boolean
          maintenance_message?: string
          maintenance_auto_on_at?: string | null
          maintenance_auto_off_at?: string | null
          auto_payout_enabled?: boolean
          auto_payout_max_amount?: number
          auto_approve_org_signup?: boolean
          admin_email_alerts_enabled?: boolean
          admin_alert_recipient_email?: string
          email_alert_new_signup?: boolean
          email_alert_pro_upgrade?: boolean
          email_alert_partner_request?: boolean
          email_alert_withdrawal?: boolean
          email_alert_support_inquiry?: boolean
          email_alert_security?: boolean
          updated_at?: string
        }
        Update: {
          id?: string
          is_maintenance?: boolean
          maintenance_message?: string
          maintenance_auto_on_at?: string | null
          maintenance_auto_off_at?: string | null
          auto_payout_enabled?: boolean
          auto_payout_max_amount?: number
          auto_approve_org_signup?: boolean
          admin_email_alerts_enabled?: boolean
          admin_alert_recipient_email?: string
          email_alert_new_signup?: boolean
          email_alert_pro_upgrade?: boolean
          email_alert_partner_request?: boolean
          email_alert_withdrawal?: boolean
          email_alert_support_inquiry?: boolean
          email_alert_security?: boolean
          updated_at?: string
        }
      }
      payments: {
        Row: {
          id: string
          user_id: string
          reference: string
          amount: number
          currency: string
          plan: string
          status: string
          gateway_response: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          reference: string
          amount: number
          currency?: string
          plan?: string
          status?: string
          gateway_response?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          reference?: string
          amount?: number
          currency?: string
          plan?: string
          status?: string
          gateway_response?: Json | null
          created_at?: string
        }
      }
      wallet_transactions: {
        Row: {
          id: string
          user_id: string
          type: 'commission_credit' | 'withdrawal_debit' | 'withdrawal_refund' | 'milestone_bonus'
          amount: number
          balance_before: number
          balance_after: number
          reference: string | null
          description: string
          metadata: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          type: 'commission_credit' | 'withdrawal_debit' | 'withdrawal_refund' | 'milestone_bonus'
          amount: number
          balance_before: number
          balance_after: number
          reference?: string | null
          description: string
          metadata?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          type?: 'commission_credit' | 'withdrawal_debit' | 'withdrawal_refund'
          amount?: number
          balance_before?: number
          balance_after?: number
          reference?: string | null
          description?: string
          metadata?: Json | null
          created_at?: string
        }
      }
      monetization_audit_logs: {
        Row: {
          id: string
          actor_id: string | null
          target_user_id: string
          event_type: string
          details: Json
          created_at: string
        }
        Insert: {
          id?: string
          actor_id?: string | null
          target_user_id: string
          event_type: string
          details?: Json
          created_at?: string
        }
        Update: {
          id?: string
          actor_id?: string | null
          target_user_id?: string
          event_type?: string
          details?: Json
          created_at?: string
        }
      }
      system_audit_logs: {
        Row: {
          id: string
          actor_id: string | null
          actor_email: string | null
          actor_role: string | null
          action: string
          target_table: string
          target_id: string | null
          target_label: string | null
          old_data: Json | null
          new_data: Json | null
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          actor_id?: string | null
          actor_email?: string | null
          actor_role?: string | null
          action: string
          target_table: string
          target_id?: string | null
          target_label?: string | null
          old_data?: Json | null
          new_data?: Json | null
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          actor_id?: string | null
          actor_email?: string | null
          actor_role?: string | null
          action?: string
          target_table?: string
          target_id?: string | null
          target_label?: string | null
          old_data?: Json | null
          new_data?: Json | null
          metadata?: Json
          created_at?: string
        }
      }
      auth_audit_logs: {
        Row: {
          id: string
          user_id: string | null
          email_attempted: string | null
          event_type: string
          user_agent: string | null
          device_summary: string | null
          is_suspicious: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string | null
          email_attempted?: string | null
          event_type: string
          user_agent?: string | null
          device_summary?: string | null
          is_suspicious?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string | null
          email_attempted?: string | null
          event_type?: string
          user_agent?: string | null
          device_summary?: string | null
          is_suspicious?: boolean
          created_at?: string
        }
      }
      api_rate_limits: {
        Row: {
          bucket_key: string
          window_start: string
          request_count: number
        }
        Insert: {
          bucket_key: string
          window_start: string
          request_count?: number
        }
        Update: {
          bucket_key?: string
          window_start?: string
          request_count?: number
        }
      }
      partner_applications: {
        Row: {
          id: string
          user_id: string
          requested_label: 'individual' | 'organization'
          requested_tier: 'creator' | 'coaching_center'
          organization_or_brand_name: string
          preferred_settlement_mode: 'online_code' | 'bulk_cash' | 'both' | null
          audience_info: string | null
          status: 'pending' | 'approved' | 'rejected'
          admin_note: string | null
          reviewed_by: string | null
          reviewed_by_email: string | null
          reviewed_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          requested_label: 'individual' | 'organization'
          requested_tier: 'creator' | 'coaching_center'
          organization_or_brand_name: string
          preferred_settlement_mode?: 'online_code' | 'bulk_cash' | 'both' | null
          audience_info?: string | null
          status?: 'pending' | 'approved' | 'rejected'
          admin_note?: string | null
          reviewed_by?: string | null
          reviewed_by_email?: string | null
          reviewed_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          requested_label?: 'individual' | 'organization'
          requested_tier?: 'creator' | 'coaching_center'
          organization_or_brand_name?: string
          preferred_settlement_mode?: 'online_code' | 'bulk_cash' | 'both' | null
          audience_info?: string | null
          status?: 'pending' | 'approved' | 'rejected'
          admin_note?: string | null
          reviewed_by?: string | null
          reviewed_by_email?: string | null
          reviewed_at?: string | null
          created_at?: string
        }
      }
      bulk_settlement_batches: {
        Row: {
          id: string
          center_user_id: string
          center_email: string
          organization_name: string | null
          student_count: number
          rate_per_student: number
          gross_collected: number
          center_commission_retained: number
          net_remitted_to_platform: number
          payment_receipt_note: string
          student_emails: string[]
          upgraded_emails: string[]
          skipped_emails: string[]
          status: 'pending' | 'approved' | 'rejected'
          admin_note: string | null
          processed_by: string | null
          processed_by_email: string | null
          processed_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          center_user_id: string
          center_email: string
          organization_name?: string | null
          student_count: number
          rate_per_student: number
          gross_collected: number
          center_commission_retained: number
          net_remitted_to_platform: number
          payment_receipt_note: string
          student_emails: string[]
          upgraded_emails?: string[]
          skipped_emails?: string[]
          status?: 'pending' | 'approved' | 'rejected'
          admin_note?: string | null
          processed_by?: string | null
          processed_by_email?: string | null
          processed_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          center_user_id?: string
          center_email?: string
          organization_name?: string | null
          student_count?: number
          rate_per_student?: number
          gross_collected?: number
          center_commission_retained?: number
          net_remitted_to_platform?: number
          payment_receipt_note?: string
          student_emails?: string[]
          upgraded_emails?: string[]
          skipped_emails?: string[]
          status?: 'pending' | 'approved' | 'rejected'
          admin_note?: string | null
          processed_by?: string | null
          processed_by_email?: string | null
          processed_at?: string | null
          created_at?: string
        }
      }
      user_notifications: {
        Row: {
          id: string
          user_id: string
          event_key: string
          title: string
          message: string
          category: 'welcome' | 'partnership' | 'monetization' | 'payout' | 'account' | 'admin' | 'general'
          action_url: string | null
          is_read: boolean
          read_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          event_key: string
          title: string
          message: string
          category?: 'welcome' | 'partnership' | 'monetization' | 'payout' | 'account' | 'admin' | 'general'
          action_url?: string | null
          is_read?: boolean
          read_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          event_key?: string
          title?: string
          message?: string
          category?: 'welcome' | 'partnership' | 'monetization' | 'payout' | 'account' | 'admin' | 'general'
          action_url?: string | null
          is_read?: boolean
          read_at?: string | null
          created_at?: string
        }
      }
      notification_templates: {
        Row: {
          event_key: string
          label: string
          description: string
          category: 'welcome' | 'partnership' | 'monetization' | 'payout' | 'account' | 'admin' | 'general'
          title_template: string
          message_template: string
          default_title: string
          default_message: string
          available_placeholders: string[]
          is_enabled: boolean
          updated_by: string | null
          updated_by_email: string | null
          updated_at: string
        }
        Insert: {
          event_key: string
          label: string
          description: string
          category: 'welcome' | 'partnership' | 'monetization' | 'payout' | 'account' | 'admin' | 'general'
          title_template: string
          message_template: string
          default_title: string
          default_message: string
          available_placeholders?: string[]
          is_enabled?: boolean
          updated_by?: string | null
          updated_by_email?: string | null
          updated_at?: string
        }
        Update: {
          event_key?: string
          label?: string
          description?: string
          category?: 'welcome' | 'partnership' | 'monetization' | 'payout' | 'account' | 'admin' | 'general'
          title_template?: string
          message_template?: string
          default_title?: string
          default_message?: string
          available_placeholders?: string[]
          is_enabled?: boolean
          updated_by?: string | null
          updated_by_email?: string | null
          updated_at?: string
        }
      }
      admin_email_logs: {
        Row: {
          id: string
          event_category: 'new_signup' | 'pro_upgrade' | 'partner_request' | 'withdrawal' | 'support_inquiry' | 'security' | 'test'
          subject: string
          recipient_email: string
          provider: 'resend' | 'brevo' | 'none' | null
          status: 'queued' | 'sent' | 'skipped' | 'failed'
          error_message: string | null
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          event_category: 'new_signup' | 'pro_upgrade' | 'partner_request' | 'withdrawal' | 'support_inquiry' | 'security' | 'test'
          subject: string
          recipient_email: string
          provider?: 'resend' | 'brevo' | 'none' | null
          status?: 'queued' | 'sent' | 'skipped' | 'failed'
          error_message?: string | null
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          event_category?: 'new_signup' | 'pro_upgrade' | 'partner_request' | 'withdrawal' | 'support_inquiry' | 'security' | 'test'
          subject?: string
          recipient_email?: string
          provider?: 'resend' | 'brevo' | 'none' | null
          status?: 'queued' | 'sent' | 'skipped' | 'failed'
          error_message?: string | null
          metadata?: Json
          created_at?: string
        }
      }
    }
    Functions: {
      validate_referral_code: {
        Args: {
          p_code: string
        }
        Returns: {
          valid: boolean
          referrer_name: string | null
        }
      }
      get_my_referrals: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          referred_id: string
          candidate_name: string
          reward_amount: number
          status: string
          created_at: string
        }[]
      }
      process_verified_pro_upgrade: {
        Args: {
          p_user_id: string
          p_reference: string
          p_amount: number
          p_gateway_response?: Json
        }
        Returns: {
          success: boolean
          already_processed: boolean
        }
      }
      accept_monetization_tier_offer: {
        Args: Record<PropertyKey, never>
        Returns: {
          success: boolean
          new_rate?: number
          message?: string
        }
      }
      request_affiliate_payout: {
        Args: {
          p_amount: number
        }
        Returns: {
          success: boolean
          payout_id?: string
          new_balance?: number
          message?: string
        }
      }
      admin_process_payout: {
        Args: {
          p_payout_id: string
          p_action: 'approve' | 'reject'
          p_notes?: string | null
        }
        Returns: {
          success: boolean
          action?: string
          refunded_amount?: number
          message?: string
        }
      }
      log_auth_event: {
        Args: {
          p_event_type: string
          p_email?: string | null
          p_user_agent?: string | null
        }
        Returns: {
          success: boolean
          is_suspicious: boolean
        }
      }
      check_rate_limit: {
        Args: {
          p_bucket_key: string
          p_max_requests: number
          p_window_seconds: number
        }
        Returns: boolean
      }
      mark_admin_notification_read: {
        Args: {
          p_notification_id: string
        }
        Returns: {
          success: boolean
        }
      }
      claim_payout_for_paystack: {
        Args: {
          p_payout_id: string
          p_mode?: string
        }
        Returns: {
          success: boolean
          message?: string
          payout?: Json
        }
      }
      admin_record_manual_payout: {
        Args: {
          p_payout_id: string
          p_receipt_note: string
        }
        Returns: {
          success: boolean
          status?: string
          processed_by_email?: string
          message?: string
        }
      }
      submit_partner_application: {
        Args: {
          p_requested_label: 'individual' | 'organization'
          p_requested_tier: 'creator' | 'coaching_center'
          p_brand_name: string
          p_settlement_mode?: string | null
          p_audience_info?: string | null
        }
        Returns: {
          success: boolean
          application_id?: string
          message?: string
        }
      }
      review_partner_application: {
        Args: {
          p_application_id: string
          p_decision: 'approved' | 'rejected'
          p_custom_rate?: number | null
          p_settlement_mode?: string | null
          p_admin_note?: string | null
        }
        Returns: {
          success: boolean
          decision?: string
          message?: string
        }
      }
      admin_update_account_partner_settings: {
        Args: {
          p_user_id: string
          p_account_label: 'individual' | 'organization'
          p_partner_tier: 'student' | 'creator' | 'coaching_center'
          p_custom_rate?: number | null
          p_settlement_mode?: string | null
          p_organization_name?: string | null
        }
        Returns: {
          success: boolean
          message?: string
        }
      }
      org_update_settlement_mode: {
        Args: {
          p_mode: 'online_code' | 'bulk_cash' | 'both'
        }
        Returns: {
          success: boolean
          mode?: string
          message?: string
        }
      }
      preview_bulk_student_emails: {
        Args: {
          p_emails: string[]
        }
        Returns: {
          success: boolean
          eligible_free_emails: string[]
          already_pro_emails: string[]
          unregistered_emails: string[]
        }
      }
      org_submit_bulk_cash_batch: {
        Args: {
          p_student_emails: string[]
          p_receipt_note: string
        }
        Returns: {
          success: boolean
          batch_id?: string
          student_count?: number
          net_remitted_to_platform?: number
          message?: string
        }
      }
      admin_process_bulk_cash_batch: {
        Args: {
          p_batch_id: string
          p_decision: 'approved' | 'rejected'
          p_admin_note?: string | null
        }
        Returns: {
          success: boolean
          decision?: string
          upgraded_count?: number
          message?: string
        }
      }
      mark_user_notification_read: {
        Args: {
          p_notification_id: string
        }
        Returns: undefined
      }
      mark_all_user_notifications_read: {
        Args: Record<string, never>
        Returns: undefined
      }
      admin_save_notification_template: {
        Args: {
          p_event_key: string
          p_title: string
          p_message: string
          p_is_enabled: boolean
        }
        Returns: {
          success: boolean
          message?: string
        }
      }
      admin_reset_notification_template: {
        Args: {
          p_event_key: string
        }
        Returns: {
          success: boolean
          title_template?: string
          message_template?: string
          is_enabled?: boolean
          message?: string
        }
      }
      super_admin_update_email_alert_settings: {
        Args: {
          p_enabled: boolean
          p_recipient_email: string
          p_new_signup: boolean
          p_pro_upgrade: boolean
          p_partner_request: boolean
          p_withdrawal: boolean
          p_support_inquiry: boolean
          p_security: boolean
        }
        Returns: {
          success: boolean
          message?: string
        }
      }
      complete_oauth_onboarding: {
        Args: {
          p_full_name: string
          p_track: 'Science' | 'Arts' | 'Commercial'
          p_gender: 'male' | 'female'
          p_account_label: 'individual' | 'organization'
          p_organization_name?: string | null
          p_referral_code?: string | null
        }
        Returns: {
          success: boolean
          message?: string
        }
      }
    }
  }
}

