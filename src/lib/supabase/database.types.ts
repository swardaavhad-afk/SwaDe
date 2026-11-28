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
    Functions: Record<string, never>;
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
