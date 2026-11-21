import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CreateGuestDto, blankToUndefined } from './create-guest.dto';

/** One bulk import row: a new guest, plus (by name) who they are a plus one of. */
export class BulkGuestRowDto extends CreateGuestDto {
  /** The name of the guest this one is a plus one of: someone already on the list or elsewhere in the import. */
  @blankToUndefined()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  plusOneOfName?: string;
}
