import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, ValidateIf, ValidateNested } from 'class-validator';
import { RsvpStatus } from '@prisma/client';
import { blankToNull, blankToUndefined } from '../../common/blank';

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

const COMING: RsvpStatus[] = [RsvpStatus.ATTENDING, RsvpStatus.MAYBE];

/** Whether the guest, or anyone they answered for, is coming (attending or maybe). */
export function someoneComing(dto: Pick<SubmitRsvpDto, 'status' | 'household'>): boolean {
  if (COMING.includes(dto.status)) return true;
  return Array.isArray(dto.household) && dto.household.some(h => COMING.includes(h?.status));
}

export class SubmitRsvpDto {
  @IsEnum(RsvpStatus)
  status!: RsvpStatus;

  @IsInt()
  @Min(0)
  attendeeCount!: number;

  /**
   * Needed when anyone in this answer is coming (the guest, or a plus one answered for here), so the
   * couple can reach them. Optional when everyone declines. If given, it must be a valid email. A blank
   * email counts as "not given" and leaves any email already saved on the RSVP alone.
   */
  @blankToUndefined()
  @ValidateIf((o: SubmitRsvpDto) => o.email !== undefined || someoneComing(o))
  @IsEmail({}, { message: 'Please enter a valid email address' })
  email?: string;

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
