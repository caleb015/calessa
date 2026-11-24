import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { RsvpStatus } from '@prisma/client';
import { blankToNull, trimmed } from '../../common/blank';

/** One answer for someone in the guest's party (one of their plus ones), given from the guest's own link. */
export class HouseholdAnswerDto {
  @IsUUID()
  guestId!: string;

  @IsIn([RsvpStatus.ATTENDING, RsvpStatus.DECLINED, RsvpStatus.MAYBE])
  status!: RsvpStatus;

  @blankToNull()
  @IsOptional()
  @IsString()
  dietaryRestrictions?: string | null;
}

export class SubmitRsvpDto {
  @IsEnum(RsvpStatus)
  status!: RsvpStatus;

  @IsInt()
  @Min(0)
  attendeeCount!: number;

  @trimmed()
  @IsEmail({}, { message: 'Please enter a valid email address' })
  email!: string;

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

  /** Answers for the guest's plus ones. Anyone left out keeps their current answer. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => HouseholdAnswerDto)
  household?: HouseholdAnswerDto[];
}
