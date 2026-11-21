import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { RsvpStatus } from '@prisma/client';

/** One answer for someone in the guest's party (one of their plus ones), given from the guest's own link. */
export class HouseholdAnswerDto {
  @IsUUID()
  guestId!: string;

  @IsIn([RsvpStatus.ATTENDING, RsvpStatus.DECLINED, RsvpStatus.MAYBE])
  status!: RsvpStatus;

  @IsOptional()
  @IsString()
  dietaryRestrictions?: string;
}

export class SubmitRsvpDto {
  @IsEnum(RsvpStatus)
  status!: RsvpStatus;

  @IsInt()
  @Min(0)
  attendeeCount!: number;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  plusOneName?: string;

  @IsOptional()
  @IsString()
  mealPreference?: string;

  @IsOptional()
  @IsString()
  dietaryRestrictions?: string;

  @IsOptional()
  @IsString()
  message?: string;

  @IsOptional()
  @IsString()
  songRequest?: string;

  /** Answers for the guest's plus ones. Anyone left out keeps their current answer. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => HouseholdAnswerDto)
  household?: HouseholdAnswerDto[];
}
