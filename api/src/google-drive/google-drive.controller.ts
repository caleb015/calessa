import { Controller, Delete, Get, HttpCode, HttpStatus, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GoogleDriveService } from './google-drive.service';
import { DriveCopyService } from './drive-copy.service';

type AuthedRequest = Request & { user: { userId: string } };


/** Dashboard: connect, see progress, retry, disconnect. */
@Controller('admin/google-drive')
@UseGuards(JwtAuthGuard)
export class AdminGoogleDriveController {
  constructor(private readonly drive: GoogleDriveService, private readonly copier: DriveCopyService) {}

  @Get()
  status() {
    return this.drive.status();
  }

  /** Where to send the browser to approve access in Google. */
  @Post('connect')
  connect(@Req() req: AuthedRequest) {
    return { url: this.drive.connectUrl(req.user.userId) };
  }

  @Post('retry')
  async retry() {
    return { requeued: await this.copier.retryFailed() };
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  disconnect() {
    return this.drive.disconnect();
  }
}

/** Google sends the browser back here after the couple approves (or cancels). The state proves who started it. */
@Controller('google-drive')
export class GoogleDriveCallbackController {
  constructor(private readonly drive: GoogleDriveService, private readonly copier: DriveCopyService) {}

  @Get('callback')
  async callback(@Query() query: { code?: string; state?: string; error?: string }, @Res() res: Response) {
    const next = await this.drive.finishConnecting(query);
    if (next.endsWith('drive=connected')) this.copier.scheduleCopy(1_000);
    res.redirect(next);
  }
}
