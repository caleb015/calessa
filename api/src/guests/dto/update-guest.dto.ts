import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { blankToNull, trimmed } from '../../common/blank';

// Optional text fields follow the same rules as adding a guest: leaving one blank is fine (it clears
// the field), and an email is only checked when one is given.
export class UpdateGuestDto {
  @trimmed()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Name cannot be blank' })
  @MaxLength(200)
  primaryName?: string;

  @blankToNull()
  @IsOptional()
  @IsEmail({}, { message: 'Email must be a valid email address' })
  email?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  group?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  allowedPartySize?: number;

  @IsOptional()
  @IsBoolean()
  plusOneAllowed?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresMealSelection?: boolean;

  @trimmed()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Invitation code cannot be blank' })
  @MaxLength(50)
  invitationCode?: string;

  @blankToNull()
  @IsOptional()
  @IsString()
  notes?: string | null;

  /** The greeting name for the guest's party on their RSVP page; empty clears it. */
  @blankToNull()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  partyName?: string | null;

  /** The guest this one is a plus one of; null (or empty) makes them nobody's plus one. */
  @Transform(({ value }) => (value === '' ? null : value))
  @IsOptional()
  @IsUUID()
  plusOneOfId?: string | null;
}
