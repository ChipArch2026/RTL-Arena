module dut (
  input  wire [255:0] din,
  input  wire [2:0] sel,
  output wire [31:0] y
);

  assign y = din[sel * 32 +: 32];
endmodule
