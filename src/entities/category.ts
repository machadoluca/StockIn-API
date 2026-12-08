import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  RelationId
} from 'typeorm';
import Company from './company';

@Entity('categories')
class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', name: 'product_category_name' })
  name: string;

  @Column({ type: 'varchar', name: 'product_category_name_english' })
  translation: string;

  @Column({ type: 'float', name: 'trend_percentage', nullable: true })
  trendPercentage: number;

  @Column({ type: 'float', name: 'trend_type', nullable: true })
  trendType: number;

  @ManyToOne(() => Company)
  @JoinColumn({ name: 'company_id' })
  company: Company;

  @RelationId((Category: Category) => Category.company)
  companyId: string;
}

export default Category;
