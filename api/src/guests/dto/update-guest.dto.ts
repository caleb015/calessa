import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export class UpdateGuestDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  primaryName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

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

  @IsOptional()
  @IsString()
  @MaxLength(50)
  invitationCode?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  /** The greeting name for the guest's party on their RSVP page; empty clears it. */
  @Transform(({ value }) => (typeof value === 'string' && !value.trim() ? null : value))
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
