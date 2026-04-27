export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      chat_messages: {
        Row: {
          attachments: Json;
          content: string;
          created_at: string;
          id: string;
          persona_label: string | null;
          role: 'assistant' | 'user';
          thread_id: string;
          user_id: string;
        };
        Insert: {
          attachments?: Json;
          content?: string;
          created_at?: string;
          id?: string;
          persona_label?: string | null;
          role: 'assistant' | 'user';
          thread_id: string;
          user_id: string;
        };
        Update: {
          attachments?: Json;
          content?: string;
          created_at?: string;
          id?: string;
          persona_label?: string | null;
          role?: 'assistant' | 'user';
          thread_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'chat_messages_thread_id_fkey';
            columns: ['thread_id'];
            isOneToOne: false;
            referencedRelation: 'chat_threads';
            referencedColumns: ['id'];
          },
        ];
      };
      chat_threads: {
        Row: {
          active_persona: string | null;
          created_at: string;
          id: string;
          last_message_at: string | null;
          last_message_preview: string | null;
          source: 'manual' | 'screenshot';
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          active_persona?: string | null;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          source?: 'manual' | 'screenshot';
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          active_persona?: string | null;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          last_message_preview?: string | null;
          source?: 'manual' | 'screenshot';
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          active_persona: string | null;
          created_at: string;
          email: string;
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          active_persona?: string | null;
          created_at?: string;
          email: string;
          id: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          active_persona?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      billing_subscriptions: {
        Row: {
          access_level: 'active' | 'inactive' | 'trial';
          created_at: string;
          entitlement_id: string;
          expires_at: string | null;
          is_active: boolean;
          latest_purchase_at: string | null;
          original_purchase_at: string | null;
          period_type: string | null;
          product_identifier: string | null;
          revenuecat_original_app_user_id: string | null;
          store: string | null;
          stripe_customer_id: string | null;
          stripe_subscription_id: string | null;
          sync_payload: Json;
          sync_source: 'app' | 'manual' | 'webhook';
          trial_active: boolean;
          trial_ends_at: string | null;
          updated_at: string;
          user_id: string;
          will_renew: boolean;
        };
        Insert: {
          access_level?: 'active' | 'inactive' | 'trial';
          created_at?: string;
          entitlement_id: string;
          expires_at?: string | null;
          is_active?: boolean;
          latest_purchase_at?: string | null;
          original_purchase_at?: string | null;
          period_type?: string | null;
          product_identifier?: string | null;
          revenuecat_original_app_user_id?: string | null;
          store?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          sync_payload?: Json;
          sync_source?: 'app' | 'manual' | 'webhook';
          trial_active?: boolean;
          trial_ends_at?: string | null;
          updated_at?: string;
          user_id: string;
          will_renew?: boolean;
        };
        Update: {
          access_level?: 'active' | 'inactive' | 'trial';
          created_at?: string;
          entitlement_id?: string;
          expires_at?: string | null;
          is_active?: boolean;
          latest_purchase_at?: string | null;
          original_purchase_at?: string | null;
          period_type?: string | null;
          product_identifier?: string | null;
          revenuecat_original_app_user_id?: string | null;
          store?: string | null;
          stripe_customer_id?: string | null;
          stripe_subscription_id?: string | null;
          sync_payload?: Json;
          sync_source?: 'app' | 'manual' | 'webhook';
          trial_active?: boolean;
          trial_ends_at?: string | null;
          updated_at?: string;
          user_id?: string;
          will_renew?: boolean;
        };
        Relationships: [];
      };
      roster_people: {
        Row: {
          created_at: string;
          id: string;
          insight: string;
          name: string;
          order_index: number;
          run_id: string;
          screenshot_file_name: string;
          screenshot_height: number | null;
          screenshot_mime_type: string;
          screenshot_path: string;
          screenshot_width: number | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          insight: string;
          name: string;
          order_index?: number;
          run_id: string;
          screenshot_file_name: string;
          screenshot_height?: number | null;
          screenshot_mime_type: string;
          screenshot_path: string;
          screenshot_width?: number | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          insight?: string;
          name?: string;
          order_index?: number;
          run_id?: string;
          screenshot_file_name?: string;
          screenshot_height?: number | null;
          screenshot_mime_type?: string;
          screenshot_path?: string;
          screenshot_width?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'roster_people_run_id_fkey';
            columns: ['run_id'];
            isOneToOne: false;
            referencedRelation: 'roster_runs';
            referencedColumns: ['id'];
          },
        ];
      };
      roster_runs: {
        Row: {
          archetype: string;
          created_at: string;
          detail: Json;
          id: string;
          score: number;
          summary: string;
          trend: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          archetype: string;
          created_at?: string;
          detail?: Json;
          id?: string;
          score: number;
          summary: string;
          trend: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          archetype?: string;
          created_at?: string;
          detail?: Json;
          id?: string;
          score?: number;
          summary?: string;
          trend?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
