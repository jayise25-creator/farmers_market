import { ForbiddenException } from '@nestjs/common';
import { ReserveTermsRepository } from '../../src/modules/catalogue/reserve-terms.repository';

describe('ReserveTermsRepository', () => {
  it('requires the listing to belong to the requesting farmer', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repository = new ReserveTermsRepository({ listingReserveTerms: { findFirst } } as never);

    await expect(repository.findForOwningFarmer('listing-a', 'farmer-a')).rejects.toThrow(ForbiddenException);
    expect(findFirst).toHaveBeenCalledWith({ where: { listingId: 'listing-a', listing: { farmerProfileId: 'farmer-a' } } });
  });
});
