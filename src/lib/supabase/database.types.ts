/**
 * Database types. Hand-written to match supabase/migrations until the
 * Supabase CLI is set up; then regenerate with:
 *   npx supabase gen types typescript --project-id <ref> > src/lib/supabase/database.types.ts
 */
export type UserRole = "customer" | "operator" | "admin" | "provider";
export type PreferredLanguage = "en" | "hi";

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
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      user_role: UserRole;
      preferred_language: PreferredLanguage;
    };
    CompositeTypes: Record<string, never>;
  };
}
