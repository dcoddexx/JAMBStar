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
          paystack_recipient_code?: string | null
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
          status: 'pending' | 'completed' | 'cancelled'
          payment_reference: string | null
          created_at: string
        }
        Insert: {
          id?: string
          referrer_id: string
          referred_id: string
          reward_amount?: number
          status?: 'pending' | 'completed' | 'cancelled'
          payment_reference?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          referrer_id?: string
          referred_id?: string
          reward_amount?: number
          status?: 'pending' | 'completed' | 'cancelled'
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
          type: 'PAYOUT_LOW_BALANCE' | 'PAYOUT_PENDING_REVIEW' | 'PAYOUT_FAILED'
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
          type: 'PAYOUT_LOW_BALANCE' | 'PAYOUT_PENDING_REVIEW' | 'PAYOUT_FAILED'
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
          type: 'commission_credit' | 'withdrawal_debit' | 'withdrawal_refund'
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
          type: 'commission_credit' | 'withdrawal_debit' | 'withdrawal_refund'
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
    }
  }
}

