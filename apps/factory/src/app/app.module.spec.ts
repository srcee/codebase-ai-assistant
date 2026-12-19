import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { FactoryProjectsService } from './modules/projects/services/factory-projects.service';

describe('AppModule', () => {
  it('resolves every provider in the module graph', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    expect(moduleRef.get(FactoryProjectsService)).toBeInstanceOf(
      FactoryProjectsService,
    );
    await moduleRef.close();
  });
});
