// Generic sample data only. Do not publish real household layouts in this file.
const fixture=(id,room,name,kind)=>({id,room,name,kind,notes:""});
const circuit=(slot,name,amps,fixtures=[],extra={})=>({id:`c-${slot}`,slot,poles:1,tandem:"",amps,name,notes:"",verified:"",fixtures,...extra});
export const sample={schema_version:1,revision:0,panels:[{
  id:"main-panel",name:"Main panel",location:"Utility room",spaces:30,main_amps:200,
  circuits:[
    circuit(1,"Kitchen counter",20,[{...fixture("f-1","Kitchen","Counter outlets","outlet"),device_id:"sample-plug",entity_id:"switch.counter_plug"}],{verified:"2026-12-01",power_entity_id:"sensor.kitchen_circuit_power",energy_entity_id:"sensor.kitchen_circuit_energy"}),
    circuit(2,"Dryer",30,[fixture("f-2","Laundry","Electric dryer","appliance")],{poles:2,verified:"2026-12-01"}),
    circuit(3,"Kitchen & dining lights",15,[fixture("f-3","Kitchen","Ceiling lights","light"),fixture("f-4","Dining room","Pendant light","light")]),
    circuit(5,"Dishwasher",20,[fixture("f-5","Kitchen","Dishwasher","appliance")],{verified:"2026-12-01"}),
    circuit(6,"Bedrooms",15,[fixture("f-6","Bedroom 1","Window-wall outlets","outlet"),fixture("f-7","Bedroom 2","Ceiling light","light")]),
    circuit(7,"Furnace",15,[fixture("f-8","Utility room","Furnace","equipment")],{notes:"Confirm the service switch location."}),
    circuit(8,"Garage",20,[fixture("f-9","Garage","Workbench outlets","outlet"),fixture("f-10","Garage","Door opener","equipment")]),
    circuit(9,"Entry & living room",15,[fixture("f-11","Entry","Ceiling light","light"),fixture("f-12","Living room","North-wall outlets","outlet")],{verified:"2026-12-02"}),
    circuit(10,"Refrigerator",20,[fixture("f-13","Kitchen","Refrigerator","appliance")]),
    circuit(12,"Range",50,[fixture("f-14","Kitchen","Electric range","appliance")],{poles:2}),
    circuit(11,"Sump pump",15,[fixture("f-15","Basement","Sump pump","equipment")]),
    circuit(16,"Air conditioner",40,[fixture("f-16","Outside","Condenser","equipment")],{poles:2}),
    circuit(15,"Home office",20,[fixture("f-17","Office","Desk outlets","outlet")],{verified:"2026-12-02"}),
    circuit(29,"Storage lights",15,[fixture("f-18","Storage","Ceiling lights","light")],{id:"c-29a",tandem:"A"}),
    circuit(29,"Basement outlets",15,[fixture("f-19","Basement","East-wall outlets","outlet")],{id:"c-29b",tandem:"B"}),
  ],
}]};
