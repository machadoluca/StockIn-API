import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('categories')
class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', name: 'product_category_name' })
  name: string;

  @Column({ type: 'varchar', name: 'product_category_name_english' })
  translation: string;
}

export default Category;
