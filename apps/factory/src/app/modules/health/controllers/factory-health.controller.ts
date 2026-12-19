import { Controller, Get } from '@nestjs/common';
import { FactoryPublic } from '../../../decorators/public.decorator';

@Controller('health')
export class FactoryHealthController {
  @FactoryPublic()
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
