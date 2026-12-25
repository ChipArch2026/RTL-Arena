module dut (
  input  wire [255:0] din,
  input  wire [2:0] sel,
  output reg  [31:0] y
);

  always @* begin
    case (sel)
      3'd0: y = din[31:0];
      3'd1: y = din[63:32];
      3'd2: y = din[95:64];
      3'd3: y = din[127:96];
      3'd4: y = din[159:128];
      3'd5: y = din[191:160];
      3'd6: y = din[223:192];
      3'd7: y = din[255:224];
      default: y = 32'd0;
    endcase
  end
endmodule
