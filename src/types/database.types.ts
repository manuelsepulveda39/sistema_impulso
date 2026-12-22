export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      admin_users: {
        Row: {
          created_at: string
          full_name: string
          is_active: boolean
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          is_active?: boolean
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          full_name?: string
          is_active?: boolean
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agenda_items: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          id: string
          start_label: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          start_label?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          start_label?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: string
        }
        Relationships: []
      }
      ballot_receipts: {
        Row: {
          client_request_id: string
          id: string
          question_id: string
          receipt_code: string
          submitted_at: string
          vote_seq: number
          voter_group_id: string
        }
        ComputedFields: never
        Insert: {
          client_request_id: string
          id?: string
          question_id: string
          receipt_code: string
          submitted_at?: string
          vote_seq: number
          voter_group_id: string
        }
        Update: {
          client_request_id?: string
          id?: string
          question_id?: string
          receipt_code?: string
          submitted_at?: string
          vote_seq?: number
          voter_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ballot_receipts_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ballot_receipts_voter_group_id_fkey"
            columns: ["voter_group_id"]
            isOneToOne: false
            referencedRelation: "voter_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      floor_requests: {
        Row: {
          client_request_id: string
          id: string
          queue_seq: number
          requested_at: string
          resolved_at: string | null
          started_at: string | null
          status: string
          voter_group_id: string
        }
        ComputedFields: never
        Insert: {
          client_request_id: string
          id?: string
          queue_seq?: never
          requested_at?: string
          resolved_at?: string | null
          started_at?: string | null
          status?: string
          voter_group_id: string
        }
        Update: {
          client_request_id?: string
          id?: string
          queue_seq?: never
          requested_at?: string
          resolved_at?: string | null
          started_at?: string | null
          status?: string
          voter_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "floor_requests_voter_group_id_fkey"
            columns: ["voter_group_id"]
            isOneToOne: false
            referencedRelation: "voter_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      floor_settings: {
        Row: {
          id: number
          is_open: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          is_open?: boolean
          updated_at?: string
        }
        Update: {
          id?: number
          is_open?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      project_images: {
        Row: {
          alt_text: string | null
          created_at: string
          display_order: number
          id: string
          image_path: string
          project_id: string
          thumb_path: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          created_at?: string
          display_order?: number
          id?: string
          image_path: string
          project_id: string
          thumb_path: string
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          display_order?: number
          id?: string
          image_path?: string
          project_id?: string
          thumb_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_images_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projection_settings: {
        Row: {
          id: number
          mode: string
          show_voting: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          mode?: string
          show_voting?: never
          updated_at?: string
        }
        Update: {
          id?: number
          mode?: string
          show_voting?: never
          updated_at?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          contacts: NonNullable<Json>
          created_at: string
          display_order: number
          id: string
          initiative: string
          is_published: boolean
          leaders: NonNullable<Json>
          needs: string
          objectives: string
          objectives_excerpt: string | null
          search_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contacts?: NonNullable<Json>
          created_at?: string
          display_order?: number
          id?: string
          initiative: string
          is_published?: boolean
          leaders?: NonNullable<Json>
          needs: string
          objectives: string
          objectives_excerpt?: never
          search_text?: string
          updated_at?: string
        }
        Update: {
          contacts?: NonNullable<Json>
          created_at?: string
          display_order?: number
          id?: string
          initiative?: string
          is_published?: boolean
          leaders?: NonNullable<Json>
          needs?: string
          objectives?: string
          objectives_excerpt?: never
          search_text?: string
          updated_at?: string
        }
        Relationships: []
      }
      question_options: {
        Row: {
          created_at: string
          display_order: number
          id: string
          image_path: string | null
          is_blank: boolean
          label: string
          question_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          image_path?: string | null
          is_blank?: boolean
          label: string
          question_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          image_path?: string | null
          is_blank?: boolean
          label?: string
          question_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          allow_repeat_option: boolean
          closed_at: string | null
          created_at: string
          description: string | null
          display_order: number
          id: string
          max_votes_per_group: number | null
          opened_at: string | null
          results_visible: boolean
          status: string
          title: string
          total_votes_enabled_snapshot: number | null
          updated_at: string
          winners_count: number
        }
        ComputedFields: never
        Insert: {
          allow_repeat_option?: boolean
          closed_at?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          max_votes_per_group?: number | null
          opened_at?: string | null
          results_visible?: boolean
          status?: string
          title: string
          total_votes_enabled_snapshot?: number | null
          updated_at?: string
          winners_count?: number
        }
        Update: {
          allow_repeat_option?: boolean
          closed_at?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          max_votes_per_group?: number | null
          opened_at?: string | null
          results_visible?: boolean
          status?: string
          title?: string
          total_votes_enabled_snapshot?: number | null
          updated_at?: string
          winners_count?: number
        }
        Relationships: []
      }
      voter_groups: {
        Row: {
          code_hash: string
          code_version: number
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
          votes_allowed: number
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          code_version?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          votes_allowed: number
        }
        Update: {
          code_hash?: string
          code_version?: number
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          votes_allowed?: number
        }
        Relationships: []
      }
      voter_login_attempts: {
        Row: {
          attempts: number
          bucket_key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bucket_key: string
          window_start: string
        }
        Update: {
          attempts?: number
          bucket_key?: string
          window_start?: string
        }
        Relationships: []
      }
      voter_sessions: {
        Row: {
          code_version: number
          created_at: string
          expires_at: string
          id: string
          last_seen_at: string | null
          revoked_at: string | null
          token_hash: string
          voter_group_id: string
        }
        ComputedFields: never
        Insert: {
          code_version: number
          created_at?: string
          expires_at: string
          id?: string
          last_seen_at?: string | null
          revoked_at?: string | null
          token_hash: string
          voter_group_id: string
        }
        Update: {
          code_version?: number
          created_at?: string
          expires_at?: string
          id?: string
          last_seen_at?: string | null
          revoked_at?: string | null
          token_hash?: string
          voter_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voter_sessions_voter_group_id_fkey"
            columns: ["voter_group_id"]
            isOneToOne: false
            referencedRelation: "voter_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      votes: {
        Row: {
          created_at: string
          id: string
          option_id: string
          question_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          option_id: string
          question_id: string
        }
        Update: {
          created_at?: string
          id?: string
          option_id?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "votes_option_fk"
            columns: ["question_id", "option_id"]
            isOneToOne: false
            referencedRelation: "question_options"
            referencedColumns: ["question_id", "id"]
          },
          {
            foreignKeyName: "votes_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_advance_floor_request: {
        Args: { p_action: string; p_request_id: string }
        Returns: Json
      }
      admin_archive_question: {
        Args: { p_question_id: string; p_reason?: string }
        Returns: Json
      }
      admin_clear_floor_queue: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_close_question: { Args: { p_question_id: string }; Returns: Json }
      admin_get_floor_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_get_live_participation: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_get_question_results: {
        Args: { p_question_id: string }
        Returns: Json
      }
      admin_open_question: { Args: { p_question_id: string }; Returns: Json }
      admin_reorder_agenda: { Args: { p_ids: string[] }; Returns: undefined }
      admin_reorder_options: {
        Args: { p_ids: string[]; p_question_id: string }
        Returns: undefined
      }
      admin_reorder_project_images: {
        Args: { p_ids: string[]; p_project_id: string }
        Returns: undefined
      }
      admin_reorder_projects: { Args: { p_ids: string[] }; Returns: undefined }
      admin_reorder_questions: { Args: { p_ids: string[] }; Returns: undefined }
      admin_revoke_group_sessions: {
        Args: { p_group_id: string }
        Returns: number
      }
      admin_set_active_agenda_item: {
        Args: { p_item_id: string; p_previous_status?: string }
        Returns: Json
      }
      admin_set_floor_open: { Args: { p_is_open: boolean }; Returns: Json }
      admin_set_projection_mode: { Args: { p_mode: string }; Returns: Json }
      admin_set_results_visible: {
        Args: { p_question_id: string; p_visible: boolean }
        Returns: Json
      }
      cancel_my_floor_request: {
        Args: { p_session_token: string }
        Returns: Json
      }
      cast_ballot: {
        Args: {
          p_client_request_id: string
          p_option_ids: string[]
          p_question_id: string
          p_session_token: string
        }
        Returns: Json
      }
      cast_vote: {
        Args: {
          p_client_request_id: string
          p_option_id: string
          p_question_id: string
          p_session_token: string
        }
        Returns: Json
      }
      get_floor_queue_state: {
        Args: { p_session_token?: string }
        Returns: Json
      }
      get_projection_state: { Args: Record<PropertyKey, never>; Returns: Json }
      get_results_summary: { Args: { p_question_id?: string }; Returns: Json }
      get_voter_context: { Args: { p_session_token: string }; Returns: Json }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      logout_voter: { Args: { p_session_token: string }; Returns: undefined }
      request_floor: {
        Args: { p_client_request_id: string; p_session_token: string }
        Returns: Json
      }
      svc_create_voter_groups: {
        Args: { p_actor_id: string; p_groups: Json }
        Returns: Json
      }
      svc_get_active_admin: { Args: { p_user_id: string }; Returns: Json }
      svc_regenerate_group_code: {
        Args: { p_actor_id: string; p_code_hash: string; p_group_id: string }
        Returns: Json
      }
      svc_taken_code_hashes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      validate_voter_code: {
        Args: { p_code_hash: string; p_rate_key: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
