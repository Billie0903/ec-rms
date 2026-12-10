# Database design (ERD)

MySQL 8, InnoDB, `utf8mb4`. The runnable schema is [`database/schema.sql`](../database/schema.sql).

**Main entities:** `users`, `residents`, `resident_relatives`, `rooms`, `beds`, `bed_assignments`, plus the resident's records: `allergies`, `health_conditions`, `medications`, `medication_administrations`, `vital_signs`, `care_notes`, `schedules`, `weekly_summaries`, `photo_updates`, `notifications` (with `notification_recipients`), `family_calls`.
**Workflow and technical tables:** `deletion_requests`, `account_invites`, `audit_logs`, `settings`, `ai_summaries` (cache).

23 tables in all. Images of the diagram below: [erd-overview.png](erd-overview.png) (tables and relationships only, for slides) and [erd.png](erd.png) (every column).

```mermaid
erDiagram
    users ||--o{ resident_relatives : "is relative in"
    residents ||--o{ resident_relatives : "has relatives"
    users ||--o{ account_invites : "receives"

    residents ||--o{ allergies : has
    residents ||--o{ health_conditions : has
    residents ||--o{ medications : takes
    medications ||--o{ medication_administrations : "dose recorded"
    users ||--o{ medication_administrations : records
    residents ||--o{ vital_signs : "measured"
    residents ||--o{ care_notes : "noted"
    residents ||--o{ schedules : "scheduled"
    residents ||--o{ weekly_summaries : "summarised"
    residents ||--o{ deletion_requests : "archive requested"
    residents ||--o{ photo_updates : "photographed"
    users ||--o{ photo_updates : posts
    residents ||--o{ notifications : "family told about"
    notifications ||--o{ notification_recipients : "sent to"
    users ||--o{ notification_recipients : "receives / reads"
    residents ||--o{ family_calls : "family phoned about"
    residents ||--o{ ai_summaries : "AI summary cached"
    users ||--o{ family_calls : "called / was called"

    users ||--o{ deletion_requests : "requests / reviews"
    users ||--o{ care_notes : writes
    users ||--o{ vital_signs : records
    users ||--o{ audit_logs : "acts"

    rooms ||--|{ beds : contains
    beds ||--o{ bed_assignments : "holds over time"
    residents ||--o{ bed_assignments : "placed in"
    users ||--o{ residents : "primary nurse of"

    users {
        int id PK
        varchar full_name
        varchar email UK "optional for relatives"
        varchar phone UK "0xxxxxxxxx; required for relatives"
        varchar password_hash "NULL until activated"
        enum role "admin | office | head_nurse | pharmacist | nurse | relative"
        boolean is_owner "1 = locked Owner, else NULL"
        enum status "invited | active | disabled"
        datetime last_login_at
        datetime password_changed_at "older sessions signed out"
        datetime created_at
        datetime updated_at
    }
    account_invites {
        int id PK
        int user_id FK
        enum purpose "activate | reset"
        char token_hash UK "SHA-256, raw token never stored"
        datetime expires_at
        datetime used_at
        int created_by FK
        datetime created_at
    }
    residents {
        int id PK
        varchar resident_code UK
        varchar full_name
        date date_of_birth
        enum gender
        varchar photo_file
        int primary_nurse_id FK "Head nurse assigns; target 8 each"
        date admission_date
        enum status "active | hospital | discharged | deceased | archived"
        enum mobility_level
        enum fall_risk "low | medium | high"
        varchar diet_notes
        varchar cognitive_status
        varchar primary_doctor
        varchar preferred_hospital
        datetime archived_at
        int created_by FK
        datetime created_at
        datetime updated_at
    }
    resident_relatives {
        int id PK
        int resident_id FK
        int relative_user_id FK
        varchar relationship
        enum access_level "full | basic"
        boolean photo_consent
        bool is_emergency_contact
        bool is_legal_guardian
        datetime consent_recorded_at
        int consent_recorded_by FK
        varchar consent_note
        bool active
        datetime created_at
    }
    allergies {
        int id PK
        int resident_id FK
        varchar allergen
        enum type "drug | food | other"
        varchar reaction
        enum severity "mild | moderate | severe"
    }
    health_conditions {
        int id PK
        int resident_id FK
        varchar name
        date since_date
        varchar notes
    }
    medications {
        int id PK
        int resident_id FK
        varchar name
        varchar dosage
        enum route
        json times_of_day "e.g. [08:00, 20:00]"
        varchar instructions
        date start_date
        date end_date
        varchar prescribed_by
        bool active
    }
    medication_administrations {
        int id PK
        int medication_id FK
        datetime scheduled_for "day + time of the dose; unique per medicine"
        enum status "given, refused, missed"
        varchar note "required unless given"
        int recorded_by FK
        datetime recorded_at
    }
    notifications {
        int id PK
        int resident_id FK
        enum kind "urgent, update, summary, photos"
        varchar title "never a diagnosis, medicine or vital sign"
        varchar body "shown only in the app"
        enum audience "all, full"
        int created_by FK "NULL = automatic"
        datetime created_at
    }
    notification_recipients {
        int notification_id PK, FK
        int user_id PK, FK
        datetime read_at
        datetime emailed_at
    }
    ai_summaries {
        int id PK
        int resident_id FK
        enum audience "staff, family_full, family_basic, weekly_draft"
        char input_hash "SHA-256 of the facts sent"
        text content
        varchar model
        int created_by FK
        datetime created_at
    }
    family_calls {
        int id PK
        int resident_id FK
        int relative_user_id FK "NULL for a number with no account"
        varchar contact_name
        varchar phone "number actually dialled"
        enum reason "hospital, fall, health_change, death, routine, other"
        enum outcome "reached, no_answer, busy, wrong_number, left_message"
        varchar note
        int called_by FK
        datetime called_at
    }
    vital_signs {
        int id PK
        int resident_id FK
        datetime measured_at
        smallint bp_systolic
        smallint bp_diastolic
        smallint pulse
        decimal temperature_c
        tinyint spo2
        decimal weight_kg
        decimal blood_sugar_mmol
        int recorded_by FK
    }
    care_notes {
        int id PK
        int resident_id FK
        enum category "daily | health | incident | activity"
        text note
        bool visible_to_family
        int author_id FK
        datetime created_at
    }
    schedules {
        int id PK
        int resident_id FK
        varchar title
        enum type "activity | appointment | therapy | visit"
        datetime start_at
        datetime end_at
        varchar location
        varchar notes
    }
    weekly_summaries {
        int id PK
        int resident_id FK
        date week_start
        text content
        enum source "ai | staff"
        datetime published_at
        int published_by FK
    }
    photo_updates {
        int id PK
        int resident_id FK
        varchar file_name UK
        varchar caption
        int posted_by FK
        datetime created_at
        datetime updated_at
    }
    deletion_requests {
        int id PK
        int resident_id FK
        int requested_by FK
        varchar reason
        enum status "pending | approved | rejected | cancelled"
        int reviewed_by FK
        varchar review_note
        datetime created_at
        datetime reviewed_at
    }
    audit_logs {
        bigint id PK
        int actor_user_id FK
        varchar action
        varchar entity_type
        int entity_id
        json before_data
        json after_data
        varchar ip_address
        datetime created_at
    }
    rooms {
        int id PK
        varchar code UK "A201, C01, CSĐB"
        enum room_type "vip | standard | special_care"
        tinyint floor
        varchar zone
        enum status "open | closed"
    }
    beds {
        int id PK
        int room_id FK
        tinyint position "1..8"
        varchar code UK "A201-1"
        enum status "in_service | out_of_service | removed"
    }
    bed_assignments {
        int id PK
        int resident_id FK
        int bed_id FK
        datetime start_at
        datetime end_at "NULL = current"
        enum end_reason "moved | discharged | deceased | archived"
        boolean gender_warning
    }
    settings {
        varchar setting_key PK "max_rooms, licensed_capacity"
        varchar value
    }
```

## Design notes

- **One `users` table for all roles.** Staff and relatives log in the same way, and `role` decides what they can do. Three roles are fixed, so an enum is simpler than a `roles` table.
- **`resident_relatives` is the access-control table.** It is many-to-many: a resident can have several relatives, and one relative can have several family members at the center. `UNIQUE (resident_id, relative_user_id)` prevents duplicate links. Unlinking sets `active = 0`, which keeps the consent history.
- **No redundancy.** Relative contact details live only in `users`. The relationship and consent live only on the link. Resident sub-records reference `residents.id` and never copy the resident's name.
- **Soft delete.** Residents are archived (`status = 'archived'`, `archived_at`) and never deleted, so every child table keeps its history. Foreign keys to `residents` use `ON DELETE RESTRICT` to block accidental hard deletes.
- **Approvals.** `deletion_requests` keeps every request, including rejected ones. A rule in the service layer allows at most one `pending` request per resident and stops the requester from reviewing their own request.
- **Invites.** Only a SHA-256 hash of the activation token is stored, so a leaked database can't be used to activate accounts.
- **Audit log** is insert-only from the app. `before_data`/`after_data` store changed fields for record edits. Log text never contains health details.
- **Photos.** Image files are not stored in the database and not in a public folder. They live in `UPLOAD_DIR` (default `server/uploads/`, ignored by Git); the database keeps only the generated file name (`residents.photo_file`, `photo_updates.file_name`). Every image is resized and re-encoded as JPEG on upload, which also removes EXIF data such as GPS location. Images are only served by `GET /api/files/...`, which checks the login: staff see all; a relative sees a profile photo only with an active link, and photo updates only with `access_level = 'full'` **and** `photo_consent = 1` on their link.
- **Rooms and beds.** A room has a type (VIP is a quality tier, not a bed count), 0 to 8 beds, a floor and a zone. Whether a bed is free is never stored: it is worked out from `bed_assignments` rows with `end_at IS NULL`. Two generated columns (`current_resident`, `current_bed`) with unique keys let the database itself allow only one current bed per resident and one current resident per bed, so two staff picking the same bed at once can't both succeed. Beds are never deleted (old placements point to them); shrinking a room marks its last beds `removed`. The room limit (21) and licensed capacity (75) live in `settings` so the Admin can change them.
- **Medication times** are a small JSON array because they're always read and written together with the medication. A per-dose `medication_logs` table is a stretch goal.
