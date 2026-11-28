ALTER TABLE "students" ADD COLUMN "profile_campus_id" UUID;

CREATE INDEX "students_institution_id_profile_campus_id_idx"
  ON "students"("institution_id", "profile_campus_id");

ALTER TABLE "students" ADD CONSTRAINT "students_profile_campus_id_fkey"
  FOREIGN KEY ("profile_campus_id") REFERENCES "campuses"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "students" ADD CONSTRAINT "student_profile_campus_scope"
  FOREIGN KEY ("profile_campus_id", "institution_id")
  REFERENCES "campuses"("id", "institution_id");
