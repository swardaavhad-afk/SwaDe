/**
 * Database types. Hand-written to match supabase/migrations until the
 * Supabase CLI is set up; then regenerate with:
 *   npx supabase gen types typescript --project-id <ref> > src/lib/supabase/database.types.ts
 */
import type { TaskActor, TaskState } from "@/domain/tasks/states";

export type UserRole = "customer" | "operator" | "admin" | "provider";
export type PreferredLanguage = "en" | "hi";
export type MessageRole = "user" | "assistant" | "system";
export type ApprovalStatusDb = "pending" | "approved" | "declined" | "expired" | "revoked" | "consumed";
// Supabase's JSON type.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          phone: string | null;
          preferred_language: PreferredLanguage;
          role: UserRole;
          onboarded_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never; // created by trigger on auth.users
        Update: {
          full_name?: string | null;
          phone?: string | null;
          preferred_language?: PreferredLanguage;
          onboarded_at?: string | null;
        };
        Relationships: [];
      };
      user_preferences: {
        Row: {
          user_id: string;
          location_label: string | null;
          city: string | null;
          latitude: number | null;
          longitude: number | null;
          location_consented_at: string | null;
          allow_medium_risk_without_prompt: boolean;
          memory_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: never; // created by trigger
        Update: {
          location_label?: string | null;
          city?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          location_consented_at?: string | null;
          allow_medium_risk_without_prompt?: boolean;
          memory_enabled?: boolean;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          request_text: string;
          state: TaskState;
          intent: string | null;
          category: string | null;
          quick_read: Json | null;
          requirements: Json | null;
          requirements_complete: boolean;
          category_details: Json | null;
          service_lat: number | null;
          service_lng: number | null;
          location_source: "device" | "map_pin" | "area" | null;
          search_radius_km: number | null;
          closed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          request_text: string;
          // System writer only (service role):
          intent?: string | null;
          category?: string | null;
          quick_read?: Json | null;
        };
        Update: {
          title?: string;
          state?: TaskState;
          intent?: string | null;
          category?: string | null;
          quick_read?: Json | null;
          requirements?: Json | null;
          requirements_complete?: boolean;
          category_details?: Json | null;
          service_lat?: number | null;
          service_lng?: number | null;
          location_source?: "device" | "map_pin" | "area" | null;
          search_radius_km?: number | null;
        };
        Relationships: [];
      };
      task_messages: {
        Row: {
          id: string;
          task_id: string;
          user_id: string;
          role: MessageRole;
          content: string;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          task_id: string;
          user_id: string;
          role: MessageRole;
          content: string;
          metadata?: Json | null;
        };
        Update: never;
        Relationships: [];
      };
      task_events: {
        Row: {
          id: string;
          task_id: string;
          user_id: string;
          type: string;
          actor: TaskActor;
          from_state: TaskState | null;
          to_state: TaskState | null;
          data: Json | null;
          created_at: string;
        };
        Insert: {
          task_id: string;
          user_id: string;
          type: string;
          actor: TaskActor;
          from_state?: TaskState | null;
          to_state?: TaskState | null;
          data?: Json | null;
        };
        Update: never;
        Relationships: [];
      };
      task_plans: {
        Row: {
          id: string;
          task_id: string;
          user_id: string;
          version: number;
          template: string;
          status: "active" | "superseded";
          requirements: Json;
          created_at: string;
        };
        Insert: {
          task_id: string;
          user_id: string;
          version: number;
          template: string;
          status?: "active" | "superseded";
          requirements: Json;
        };
        Update: { status?: "active" | "superseded" };
        Relationships: [];
      };
      task_steps: {
        Row: {
          id: string;
          plan_id: string;
          task_id: string;
          user_id: string;
          position: number;
          kind: string;
          title: string;
          description: string;
          action_kind: string | null;
          risk: "low" | "medium" | "high" | null;
          requires_approval: boolean;
          execution_mode: "direct" | "assisted" | "guided" | "unsupported";
          availability: "available" | "coming_soon" | "not_available";
          status: "pending" | "blocked" | "in_progress" | "done" | "skipped" | "failed";
          depends_on: number[];
          result: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          plan_id: string;
          task_id: string;
          user_id: string;
          position: number;
          kind: string;
          title: string;
          description: string;
          action_kind?: string | null;
          risk?: "low" | "medium" | "high" | null;
          requires_approval?: boolean;
          execution_mode: "direct" | "assisted" | "guided" | "unsupported";
          availability: "available" | "coming_soon" | "not_available";
          status?: "pending" | "blocked" | "in_progress" | "done" | "skipped" | "failed";
          depends_on?: number[];
          result?: Json | null;
        };
        Update: {
          status?: "pending" | "blocked" | "in_progress" | "done" | "skipped" | "failed";
          result?: Json | null;
        };
        Relationships: [];
      };
      task_approvals: {
        Row: {
          id: string;
          task_id: string;
          step_id: string | null;
          user_id: string;
          action: string;
          risk: "low" | "medium" | "high";
          summary: string;
          details: Json | null;
          amount_minor: number | null;
          currency: "INR";
          status: ApprovalStatusDb;
          expires_at: string;
          decided_at: string | null;
          consumed_at: string | null;
          created_at: string;
        };
        Insert: {
          task_id: string;
          step_id?: string | null;
          user_id: string;
          action: string;
          risk: "low" | "medium" | "high";
          summary: string;
          details?: Json | null;
          amount_minor?: number | null;
          expires_at: string;
        };
        Update: { status?: ApprovalStatusDb };
        Relationships: [];
      };
      tool_runs: {
        Row: {
          id: string;
          user_id: string;
          task_id: string;
          step_id: string | null;
          approval_id: string | null;
          tool_id: string;
          action_kind: string | null;
          outcome: "success" | "failed" | "refused";
          reason: string | null;
          duration_ms: number | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          task_id: string;
          step_id?: string | null;
          approval_id?: string | null;
          tool_id: string;
          action_kind?: string | null;
          outcome: "success" | "failed" | "refused";
          reason?: string | null;
          duration_ms?: number | null;
        };
        Update: never;
        Relationships: [];
      };
      service_categories: {
        Row: { id: string; label: string; description: string | null; request_fields: Json; active: boolean; sort: number; created_at: string };
        Insert: { id: string; label: string; description?: string | null; request_fields?: Json; active?: boolean; sort?: number };
        Update: { active?: boolean; label?: string; description?: string | null; request_fields?: Json; sort?: number };
        Relationships: [];
      };
      service_subcategories: {
        Row: { id: string; category_id: string; slug: string; label: string; active: boolean; sort: number };
        Insert: { category_id: string; slug: string; label: string; active?: boolean; sort?: number };
        Update: { active?: boolean; label?: string; sort?: number };
        Relationships: [];
      };
      provider_subcategories: {
        Row: { provider_id: string; subcategory_id: string };
        Insert: { provider_id: string; subcategory_id: string };
        Update: never;
        Relationships: [];
      };
      bookings: {
        Row: {
          id: string;
          task_id: string;
          user_id: string;
          quotation_id: string;
          provider_id: string | null;
          approval_id: string;
          provider_name: string;
          channel: "provider_inbox" | "assisted";
          status: "requested" | "confirmed" | "declined" | "cancelled" | "in_progress" | "completed";
          price_type: "fixed" | "estimate" | "inspection_first";
          approved_amount_minor: number | null;
          visit_charge_minor: number | null;
          preferred_time: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          service_address: string | null;
          scheduled_for: string | null;
          provider_note: string | null;
          decline_reason: string | null;
          proposed_for: string | null;
          proposed_note: string | null;
          cancelled_by: "customer" | "provider" | "system" | null;
          cancel_reason: string | null;
          final_amount_minor: number | null;
          provider_done_at: string | null;
          sent_by: string | null;
          contact_note: string | null;
          expires_at: string;
          confirmed_at: string | null;
          started_at: string | null;
          completed_at: string | null;
          cancelled_at: string | null;
          responded_at: string | null;
          created_at: string;
        };
        Insert: {
          task_id: string;
          user_id: string;
          quotation_id: string;
          provider_id: string | null;
          approval_id: string;
          provider_name: string;
          channel: "provider_inbox" | "assisted";
          price_type: "fixed" | "estimate" | "inspection_first";
          approved_amount_minor: number | null;
          visit_charge_minor: number | null;
          preferred_time?: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          service_address: string | null;
          expires_at: string;
        };
        Update: {
          status?: "requested" | "confirmed" | "declined" | "cancelled" | "in_progress" | "completed";
          scheduled_for?: string | null;
          provider_note?: string | null;
          decline_reason?: string | null;
          proposed_for?: string | null;
          proposed_note?: string | null;
          cancelled_by?: "customer" | "provider" | "system" | null;
          cancel_reason?: string | null;
          final_amount_minor?: number | null;
          provider_done_at?: string | null;
          sent_by?: string | null;
          contact_note?: string | null;
        };
        Relationships: [];
      };
      issues: {
        Row: {
          id: string;
          task_id: string;
          booking_id: string | null;
          customer_user_id: string;
          provider_id: string | null;
          provider_name: string | null;
          reporter_user_id: string | null;
          reporter_role: "customer" | "provider" | "staff";
          category: "work_not_done" | "incomplete_work" | "poor_quality" | "provider_no_show" | "customer_no_show" | "delay" | "cancellation" | "pricing" | "conduct" | "safety" | "other";
          severity: "low" | "normal" | "high" | "urgent";
          status: "open" | "under_review" | "awaiting_customer" | "awaiting_provider" | "escalated" | "resolved" | "closed";
          summary: string;
          description: string;
          assigned_to: string | null;
          sla_due_at: string;
          first_response_at: string | null;
          escalated_at: string | null;
          resolved_at: string | null;
          closed_at: string | null;
          outcome: "resolved_by_agreement" | "provider_to_return" | "no_fault_found" | "not_substantiated" | "customer_withdrew" | "referred_to_authorities" | "other" | null;
          resolution_note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          task_id: string;
          booking_id?: string | null;
          customer_user_id: string;
          provider_id?: string | null;
          provider_name?: string | null;
          reporter_user_id: string | null;
          reporter_role: "customer" | "provider" | "staff";
          category: "work_not_done" | "incomplete_work" | "poor_quality" | "provider_no_show" | "customer_no_show" | "delay" | "cancellation" | "pricing" | "conduct" | "safety" | "other";
          severity: "low" | "normal" | "high" | "urgent";
          summary: string;
          description: string;
          sla_due_at: string;
        };
        Update: {
          severity?: "low" | "normal" | "high" | "urgent";
          status?: "open" | "under_review" | "awaiting_customer" | "awaiting_provider" | "escalated" | "resolved" | "closed";
          assigned_to?: string | null;
          sla_due_at?: string;
          first_response_at?: string | null;
          outcome?: "resolved_by_agreement" | "provider_to_return" | "no_fault_found" | "not_substantiated" | "customer_withdrew" | "referred_to_authorities" | "other" | null;
          resolution_note?: string | null;
        };
        Relationships: [];
      };
      issue_messages: {
        Row: { id: string; issue_id: string; author_user_id: string | null; author_role: "customer" | "provider" | "staff" | "system"; visibility: "parties" | "internal"; body: string; created_at: string };
        Insert: { issue_id: string; author_user_id: string | null; author_role: "customer" | "provider" | "staff" | "system"; visibility: "parties" | "internal"; body: string };
        Update: never;
        Relationships: [];
      };
      issue_events: {
        Row: { id: string; issue_id: string; actor_user_id: string | null; actor_role: "customer" | "provider" | "staff" | "system"; type: string; public: boolean; data: Json | null; created_at: string };
        Insert: { issue_id: string; actor_user_id: string | null; actor_role: "customer" | "provider" | "staff" | "system"; type: string; public: boolean; data?: Json | null };
        Update: never;
        Relationships: [];
      };
      issue_evidence: {
        Row: { id: string; issue_id: string; uploaded_by: string | null; uploader_role: "customer" | "provider" | "staff"; visibility: "parties" | "staff"; storage_path: string; content_type: "image/jpeg" | "image/png" | "image/webp"; size_bytes: number; note: string | null; created_at: string };
        Insert: { issue_id: string; uploaded_by: string | null; uploader_role: "customer" | "provider" | "staff"; visibility: "parties" | "staff"; storage_path: string; content_type: "image/jpeg" | "image/png" | "image/webp"; size_bytes: number; note?: string | null };
        Update: never;
        Relationships: [];
      };
      api_idempotency: {
        Row: { user_id: string; key: string; endpoint: string; status: "pending" | "done"; response: Json | null; created_at: string };
        Insert: { user_id: string; key: string; endpoint: string; status?: "pending" | "done"; response?: Json | null };
        Update: { status?: "pending" | "done"; response?: Json | null };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          title: string;
          body: string | null;
          link: string | null;
          task_id: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          kind: string;
          title: string;
          body?: string | null;
          link?: string | null;
          task_id?: string | null;
        };
        Update: {
          read_at?: string | null;
        };
        Relationships: [];
      };
      quote_requests: {
        Row: {
          id: string;
          task_id: string;
          user_id: string;
          provider_id: string | null;
          approval_id: string;
          provider_name: string;
          brief: string;
          category_id: string | null;
          channel: "provider_inbox" | "assisted";
          status: "queued" | "sent" | "quoted" | "declined" | "cancelled";
          sent_at: string | null;
          sent_by: string | null;
          contact_note: string | null;
          responded_at: string | null;
          decline_reason: string | null;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          task_id: string;
          user_id: string;
          provider_id: string | null;
          approval_id: string;
          provider_name: string;
          brief: string;
          category_id?: string | null;
          channel: "provider_inbox" | "assisted";
          status?: "queued" | "sent";
          sent_at?: string | null;
          sent_by?: string | null;
          expires_at: string;
        };
        Update: {
          status?: "queued" | "sent" | "quoted" | "declined" | "cancelled";
          sent_by?: string | null;
          contact_note?: string | null;
          decline_reason?: string | null;
        };
        Relationships: [];
      };
      quotations: {
        Row: {
          id: string;
          request_id: string;
          task_id: string;
          user_id: string;
          provider_id: string | null;
          provider_name: string;
          price_type: "fixed" | "estimate" | "inspection_first";
          amount_minor: number | null;
          visit_charge_minor: number | null;
          scope: string;
          materials: string | null;
          timing: string | null;
          exclusions: string | null;
          warranty: string | null;
          valid_until: string | null;
          notes: string | null;
          source: "provider" | "staff";
          recorded_by: string | null;
          source_note: string | null;
          created_at: string;
        };
        Insert: {
          request_id: string;
          task_id: string;
          user_id: string;
          provider_id: string | null;
          provider_name: string;
          price_type: "fixed" | "estimate" | "inspection_first";
          amount_minor?: number | null;
          visit_charge_minor?: number | null;
          scope: string;
          materials?: string | null;
          timing?: string | null;
          exclusions?: string | null;
          warranty?: string | null;
          valid_until?: string | null;
          notes?: string | null;
          source: "provider" | "staff";
          recorded_by?: string | null;
          source_note?: string | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      service_demand: {
        Row: {
          id: string;
          user_id: string;
          task_id: string | null;
          category_id: string | null;
          area_text: string;
          area_id: string | null;
          status: "open" | "recruiting" | "fulfilled" | "closed";
          created_at: string;
          updated_at: string;
        };
        Insert: { user_id: string; task_id?: string | null; category_id?: string | null; area_text: string; area_id?: string | null };
        Update: { status?: "open" | "recruiting" | "fulfilled" | "closed" };
        Relationships: [];
      };
      service_areas: {
        Row: {
          id: string;
          slug: string;
          locality: string;
          city: string;
          state: string;
          country: string;
          center_lat: number | null;
          center_lng: number | null;
          radius_km: number;
          center_source: string | null;
          active: boolean;
          created_at: string;
        };
        Insert: {
          slug: string;
          locality: string;
          city: string;
          state: string;
          country?: string;
          center_lat?: number | null;
          center_lng?: number | null;
          radius_km?: number;
          center_source?: string | null;
          active?: boolean;
        };
        Update: { active?: boolean };
        Relationships: [];
      };
      providers: {
        Row: {
          id: string;
          business_name: string;
          description: string | null;
          languages: string[];
          years_in_business: number | null;
          working_hours: string | null;
          base_lat: number | null;
          base_lng: number | null;
          service_radius_km: number;
          accepts_scheduling: boolean;
          available_until: string | null;
          availability_confirmed_at: string | null;
          availability_confirmed_by: "provider" | "staff" | null;
          contact_name: string | null;
          phone: string;
          email: string | null;
          source: "operator_onboarding" | "self_registration" | "partnership" | "permitted_source";
          source_note: string;
          consent_at: string;
          owner_user_id: string | null;
          created_by: string | null;
          listing_status: "pending" | "listed" | "unlisted" | "rejected";
          verification_status: "unverified" | "submitted" | "under_review" | "verified" | "rejected" | "suspended";
          listed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          business_name: string;
          description?: string | null;
          languages?: string[];
          years_in_business?: number | null;
          working_hours?: string | null;
          base_lat?: number | null;
          base_lng?: number | null;
          service_radius_km?: number;
          accepts_scheduling?: boolean;
          contact_name?: string | null;
          phone: string;
          email?: string | null;
          source: "operator_onboarding" | "self_registration" | "partnership" | "permitted_source";
          source_note: string;
          consent_at: string;
          owner_user_id?: string | null;
          created_by?: string | null;
        };
        Update: {
          listing_status?: "pending" | "listed" | "unlisted" | "rejected";
          listed_at?: string | null;
          available_until?: string | null;
          availability_confirmed_by?: "provider" | "staff" | null;
          // Provider portal (Phase 11): self-editable profile fields.
          contact_name?: string | null;
          email?: string | null;
          description?: string | null;
          languages?: string[];
          years_in_business?: number | null;
          working_hours?: string | null;
          base_lat?: number | null;
          base_lng?: number | null;
          service_radius_km?: number | null;
          accepts_scheduling?: boolean;
        };
        Relationships: [];
      };
      provider_services: {
        Row: { provider_id: string; category_id: string; details: string | null };
        Insert: { provider_id: string; category_id: string; details?: string | null };
        Update: { details?: string | null };
        Relationships: [];
      };
      provider_areas: {
        Row: { provider_id: string; area_id: string };
        Insert: { provider_id: string; area_id: string };
        Update: never;
        Relationships: [];
      };
      provider_events: {
        Row: { id: string; provider_id: string; actor_user_id: string | null; actor_role: "operator" | "admin" | "provider" | "system"; type: string; data: Json | null; created_at: string };
        Insert: { provider_id: string; actor_user_id?: string | null; actor_role: "operator" | "admin" | "provider" | "system"; type: string; data?: Json | null };
        Update: never;
        Relationships: [];
      };
      ai_usage: {
        Row: {
          id: string;
          user_id: string | null;
          task_id: string | null;
          provider: string;
          model: string;
          tier: "fast" | "smart";
          purpose: string;
          outcome: "ok" | "refusal" | "invalid_output" | "error" | "guarded";
          error_code: string | null;
          input_tokens: number;
          output_tokens: number;
          cache_read_tokens: number;
          cache_write_tokens: number;
          cost_usd_micros: number | null;
          latency_ms: number | null;
          created_at: string;
        };
        Insert: {
          user_id?: string | null;
          task_id?: string | null;
          provider: string;
          model: string;
          tier: "fast" | "smart";
          purpose: string;
          outcome: "ok" | "refusal" | "invalid_output" | "error" | "guarded";
          error_code?: string | null;
          input_tokens?: number;
          output_tokens?: number;
          cache_read_tokens?: number;
          cache_write_tokens?: number;
          cost_usd_micros?: number | null;
          latency_ms?: number | null;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      booking_contact: {
        Args: { p_booking: string };
        Returns: { contact_name: string | null; contact_phone: string | null; service_address: string | null }[];
      };
      is_issue_party: {
        Args: { p_issue: string };
        Returns: boolean;
      };
      my_provider_ids: {
        Args: Record<string, never>;
        Returns: string[];
      };
      search_nearby_providers: {
        Args: { p_category: string; p_lat: number; p_lng: number; p_radius_km: number };
        Returns: {
          provider_id: string;
          business_name: string;
          description: string | null;
          languages: string[];
          years_in_business: number | null;
          working_hours: string | null;
          source: string;
          verification_status: string;
          listed_at: string | null;
          service_details: string | null;
          subcategories: string[];
          distance_km: number | null;
          approx_lat: number | null;
          approx_lng: number | null;
          availability: "available_now" | "scheduling" | "service_area";
          available_until: string | null;
          availability_confirmed_at: string | null;
          availability_confirmed_by: "provider" | "staff" | null;
          match_type: "distance" | "area";
          area_label: string | null;
        }[];
      };
    };
    Enums: {
      user_role: UserRole;
      preferred_language: PreferredLanguage;
      task_state: TaskState;
      message_role: MessageRole;
      task_actor: TaskActor;
    };
    CompositeTypes: Record<string, never>;
  };
}
