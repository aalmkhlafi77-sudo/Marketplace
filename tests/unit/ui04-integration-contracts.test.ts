import { describe, expect, it } from 'vitest';
import { majorStringToMinorInt, minorIntToMajorString } from '../../web/src/lib/price-filter.js';
import { buildVariantDimensions, resolveMatchedVariant, type ConfigVariant } from '../../web/src/components/VariableConfigurator.js';
const variant=(id:string,color:string,size:string):ConfigVariant=>({id,sku:id,color,size,priceMinor:1001,inStock:true,attributeValues:[]});
describe('UI-04 integration contracts',()=>{
 it('converts decimal SAR strings exactly without floating point rounding',()=>{
  for(const [input,expected] of [['0.29','29'],['1.01','101'],['10.01','1001'],['999999.99','99999999'],['٠٫٢٩','29']])expect(majorStringToMinorInt(input!,'SAR')).toBe(expected);
  for(const input of ['1.005','-1','1e3','Infinity','0x10','900719925474099.99'])expect(majorStringToMinorInt(input,'SAR')).toBeNull();
  expect(minorIntToMajorString('1001','SAR')).toBe('10.01');
  expect(majorStringToMinorInt('1.001','KWD')).toBe('1001');
 });
 it('resolves only complete real variant combinations',()=>{
  const variants=[variant('a','Red','S'),variant('b','Blue','L')];const dims=buildVariantDimensions(variants,[]);
  expect(resolveMatchedVariant(variants,dims,{color:'Red'})).toBeNull();
  expect(resolveMatchedVariant(variants,dims,{color:'Red',size:'L'})).toBeNull();
  expect(resolveMatchedVariant(variants,dims,{color:'Blue',size:'L'})?.id).toBe('b');
 });
 it('includes named custom variant dimensions and their option metadata',()=>{
  const variants=[{...variant('a','Red','S'),attributeValues:[{attributeId:'finish',name:'Finish',slug:'finish',value:'Matte',displayType:'image',optionMetadata:{Matte:{imagePath:'/uploads/attributes/sample.png'}}}]}];
  const dims=buildVariantDimensions(variants,[]);expect(dims.map(d=>d.key)).toEqual(['color','size','finish']);
  expect(dims[2]?.optionMetadata.Matte?.imagePath).toContain('sample.png');
  expect(resolveMatchedVariant(variants,dims,{color:'Red',size:'S',finish:'Matte'})?.id).toBe('a');
 });
});
