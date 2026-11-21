import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

// Trims text and treats a blank optional field as "not provided" (forms send '' for empty inputs).
export const blankToUndefined = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value));

export class CreateGuestDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  primaryName!: string;

  @blankToUndefined()
  @IsOptional()
  @IsEmail()
  email?: string;

  @blankToUndefined()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @blankToUndefined()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  group?: string;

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

  @blankToUndefined()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  invitationCode?: string;

  @blankToUndefined()
  @IsOptional()
  @IsString()
  notes?: string;

  /** How the RSVP page greets this guest's party; blank lists everyone's names. */
  @blankToUndefined()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  partyName?: string;

  /** The guest this one is a plus one of. */
  @blankToUndefined()
  @IsOptional()
  @IsUUID()
  plusOneOfId?: string;
}
