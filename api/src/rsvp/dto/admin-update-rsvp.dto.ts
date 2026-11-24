import { IsEmail, IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { RsvpStatus } from '@prisma/client';
import { blankToNull } from '../../common/blank';

// Editing an RSVP from the dashboard: blank fields clear, and an email is only checked when given.
export class AdminUpdateRsvpDto {
  @IsOptional()
  @IsEnum(RsvpStatus)
  status?: RsvpStatus;

  @IsOptional()
  @IsInt()
  @Min(0)
  attendeeCount?: number;

  @blankToNull()
  @IsOptional()
  @IsEmail({}, { message: 'Email must be a valid email address' })
  email?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  phone?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  plusOneName?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  mealPreference?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  dietaryRestrictions?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  message?: string | null;

  @blankToNull()
  @IsOptional()
  @IsString()
  songRequest?: string | null;
}
